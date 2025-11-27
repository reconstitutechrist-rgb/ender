import type { SupabaseClient } from '../client';
import type { ProjectMemory, MemoryCategory } from '@ender/types';

export class MemoryRepository {
  constructor(private client: SupabaseClient) {}

  /**
   * Add a new memory entry
   */
  async create(data: {
    projectId: string;
    category: MemoryCategory;
    content: string;
    metadata?: Record<string, unknown>;
    createdBy?: string;
  }): Promise<ProjectMemory> {
    const { data: memory, error } = await this.client
      .from('project_memory')
      .insert({
        project_id: data.projectId,
        category: data.category,
        content: data.content,
        metadata: data.metadata || {},
        created_by: data.createdBy,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create memory: ${error.message}`);

    return this.mapMemory(memory);
  }

  /**
   * Get memory by ID
   */
  async getById(id: string): Promise<ProjectMemory | null> {
    const { data, error } = await this.client
      .from('project_memory')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Failed to get memory: ${error.message}`);
    }

    return this.mapMemory(data);
  }

  /**
   * Get all active memory for a project
   */
  async getByProject(
    projectId: string,
    options?: {
      category?: MemoryCategory;
      includeArchived?: boolean;
      limit?: number;
    }
  ): Promise<ProjectMemory[]> {
    let query = this.client
      .from('project_memory')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (options?.category) {
      query = query.eq('category', options.category);
    }

    if (!options?.includeArchived) {
      query = query.is('archived_at', null);
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;

    if (error) throw new Error(`Failed to get project memory: ${error.message}`);

    return data.map(this.mapMemory);
  }

  /**
   * Get active (recent) memory for context
   */
  async getActiveMemory(projectId: string, maxAgeDays: number = 30): Promise<ProjectMemory[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);

    const { data, error } = await this.client
      .from('project_memory')
      .select('*')
      .eq('project_id', projectId)
      .is('archived_at', null)
      .gte('created_at', cutoffDate.toISOString())
      .order('created_at', { ascending: false });

    if (error) throw new Error(`Failed to get active memory: ${error.message}`);

    return data.map(this.mapMemory);
  }

  /**
   * Search memory using semantic search
   */
  async search(
    projectId: string,
    query: string,
    options?: {
      category?: MemoryCategory;
      limit?: number;
    }
  ): Promise<ProjectMemory[]> {
    // For now, use basic text search as fallback
    // Vector search requires embeddings to be generated first
    let dbQuery = this.client
      .from('project_memory')
      .select('*')
      .eq('project_id', projectId)
      .is('archived_at', null)
      .ilike('content', `%${query}%`)
      .order('created_at', { ascending: false })
      .limit(options?.limit || 10);

    if (options?.category) {
      dbQuery = dbQuery.eq('category', options.category);
    }

    const { data, error } = await dbQuery;

    if (error) throw new Error(`Failed to search memory: ${error.message}`);

    return data.map(this.mapMemory);
  }

  /**
   * Search memory using vector similarity (semantic search)
   * Requires embeddings to be generated for the query
   */
  async vectorSearch(
    projectId: string,
    queryEmbedding: number[],
    options?: {
      category?: MemoryCategory;
      limit?: number;
      similarityThreshold?: number;
    }
  ): Promise<Array<ProjectMemory & { similarity: number }>> {
    const limit = options?.limit || 10;
    const threshold = options?.similarityThreshold || 0.7;

    // Build the RPC call for vector similarity search using pgvector
    // Using cosine similarity: 1 - (embedding <=> query_embedding)
    let query = `
      SELECT
        pm.*,
        1 - (pme.embedding <=> '[${queryEmbedding.join(',')}]'::vector) as similarity
      FROM project_memory pm
      JOIN project_memory_embeddings pme ON pm.id = pme.memory_id
      WHERE pm.project_id = '${projectId}'
        AND pm.archived_at IS NULL
        AND 1 - (pme.embedding <=> '[${queryEmbedding.join(',')}]'::vector) >= ${threshold}
    `;

    if (options?.category) {
      query += ` AND pm.category = '${options.category}'`;
    }

    query += `
      ORDER BY pme.embedding <=> '[${queryEmbedding.join(',')}]'::vector
      LIMIT ${limit}
    `;

    const { data, error } = await this.client.rpc('exec_sql', { sql: query });

    if (error) {
      // If RPC is not available, fall back to manual query
      // This is a workaround - in production, you'd use a proper stored procedure
      const { data: embeddings, error: embError } = await this.client
        .from('project_memory_embeddings')
        .select(`
          memory_id,
          embedding,
          project_memory!inner(*)
        `)
        .eq('project_memory.project_id', projectId)
        .is('project_memory.archived_at', null)
        .limit(100); // Get more for client-side filtering

      if (embError) throw new Error(`Failed to search memory: ${embError.message}`);

      // Client-side similarity calculation (not ideal for large datasets)
      const results = embeddings
        .map((item: any) => {
          const similarity = this.cosineSimilarity(queryEmbedding, item.embedding);
          return {
            ...this.mapMemory(item.project_memory),
            similarity,
          };
        })
        .filter(item => item.similarity >= threshold)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, limit);

      if (options?.category) {
        return results.filter(r => r.category === options.category);
      }

      return results;
    }

    return data.map((row: any) => ({
      ...this.mapMemory(row),
      similarity: row.similarity,
    }));
  }

  /**
   * Store embedding for a memory entry
   */
  async storeEmbedding(memoryId: string, embedding: number[]): Promise<void> {
    const { error } = await this.client
      .from('project_memory_embeddings')
      .upsert({
        memory_id: memoryId,
        embedding: `[${embedding.join(',')}]`,
      });

    if (error) throw new Error(`Failed to store embedding: ${error.message}`);
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Vectors must have the same length');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) {
      return 0;
    }

    return dotProduct / (normA * normB);
  }

  /**
   * Archive a memory entry
   */
  async archive(id: string): Promise<void> {
    const { error } = await this.client
      .from('project_memory')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw new Error(`Failed to archive memory: ${error.message}`);
  }

  /**
   * Create a summary of multiple memory entries
   */
  async createSummary(data: {
    projectId: string;
    category: MemoryCategory;
    content: string;
    originalIds: string[];
    createdBy?: string;
  }): Promise<ProjectMemory> {
    const { data: memory, error } = await this.client
      .from('project_memory')
      .insert({
        project_id: data.projectId,
        category: data.category,
        content: data.content,
        is_summarized: true,
        summary_of: data.originalIds,
        created_by: data.createdBy,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create summary: ${error.message}`);

    // Archive the original entries
    await this.client
      .from('project_memory')
      .update({ archived_at: new Date().toISOString() })
      .in('id', data.originalIds);

    return this.mapMemory(memory);
  }

  /**
   * Delete a memory entry
   */
  async delete(id: string): Promise<void> {
    const { error } = await this.client
      .from('project_memory')
      .delete()
      .eq('id', id);

    if (error) throw new Error(`Failed to delete memory: ${error.message}`);
  }

  /**
   * Get memory entries older than a certain date for summarization
   */
  async getEntriesForSummarization(
    projectId: string,
    olderThanDays: number = 30
  ): Promise<ProjectMemory[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

    const { data, error } = await this.client
      .from('project_memory')
      .select('*')
      .eq('project_id', projectId)
      .eq('is_summarized', false)
      .is('archived_at', null)
      .lt('created_at', cutoffDate.toISOString())
      .order('category')
      .order('created_at', { ascending: true });

    if (error) throw new Error(`Failed to get entries for summarization: ${error.message}`);

    return data.map(this.mapMemory);
  }

  private mapMemory(data: any): ProjectMemory {
    return {
      id: data.id,
      projectId: data.project_id,
      category: data.category,
      content: data.content,
      metadata: data.metadata || {},
      isSummarized: data.is_summarized || false,
      summaryOf: data.summary_of,
      createdBy: data.created_by,
      createdAt: new Date(data.created_at),
      archivedAt: data.archived_at ? new Date(data.archived_at) : undefined,
    };
  }
}
