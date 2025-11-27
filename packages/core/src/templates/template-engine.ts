import type { TaskTemplate, TemplatePrompt } from '@ender/types';

export interface BuiltinTemplate {
  id: string;
  name: string;
  description: string;
  prompts: TemplatePrompt[];
  defaultValues: Record<string, unknown>;
  generatePrompt: (values: Record<string, unknown>) => string;
}

/**
 * Engine for processing task templates
 */
export class TaskTemplateEngine {
  private builtinTemplates: Map<string, BuiltinTemplate>;

  constructor(templates: BuiltinTemplate[]) {
    this.builtinTemplates = new Map(templates.map(t => [t.id, t]));
  }

  /**
   * Get a builtin template by ID
   */
  getBuiltin(id: string): BuiltinTemplate | undefined {
    return this.builtinTemplates.get(id);
  }

  /**
   * Get all builtin templates
   */
  getAllBuiltin(): BuiltinTemplate[] {
    return Array.from(this.builtinTemplates.values());
  }

  /**
   * Generate a prompt from a template and values
   */
  generatePrompt(templateId: string, values: Record<string, unknown>): string {
    const template = this.builtinTemplates.get(templateId);
    if (!template) {
      throw new Error(`Template not found: ${templateId}`);
    }

    // Merge with defaults
    const mergedValues = { ...template.defaultValues, ...values };

    // Validate required fields
    for (const prompt of template.prompts) {
      if (prompt.required && !mergedValues[prompt.key]) {
        throw new Error(`Missing required field: ${prompt.key}`);
      }
    }

    return template.generatePrompt(mergedValues);
  }

  /**
   * Generate prompt from a custom template
   */
  generateFromCustomTemplate(
    template: TaskTemplate,
    values: Record<string, unknown>
  ): string {
    // Merge with defaults
    const mergedValues = { ...template.defaultValues, ...values };

    // Validate required fields
    for (const prompt of template.prompts) {
      if (prompt.required && !mergedValues[prompt.key]) {
        throw new Error(`Missing required field: ${prompt.key}`);
      }
    }

    // Simple template string interpolation
    let result = '';
    for (const prompt of template.prompts) {
      const value = mergedValues[prompt.key];
      if (value) {
        result += `${prompt.label}: ${value}\n`;
      }
    }

    return result;
  }

  /**
   * Validate template values
   */
  validateValues(
    template: BuiltinTemplate | TaskTemplate,
    values: Record<string, unknown>
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    for (const prompt of template.prompts) {
      const value = values[prompt.key];

      if (prompt.required && !value) {
        errors.push(`${prompt.label} is required`);
        continue;
      }

      if (!value) continue;

      // Type validation
      switch (prompt.type) {
        case 'select':
          if (prompt.options && !prompt.options.includes(value as string)) {
            errors.push(`${prompt.label} must be one of: ${prompt.options.join(', ')}`);
          }
          break;
        case 'multiselect':
          if (Array.isArray(value) && prompt.options) {
            const invalid = (value as string[]).filter(v => !prompt.options!.includes(v));
            if (invalid.length > 0) {
              errors.push(`${prompt.label} contains invalid options: ${invalid.join(', ')}`);
            }
          }
          break;
      }
    }

    return { valid: errors.length === 0, errors };
  }
}
