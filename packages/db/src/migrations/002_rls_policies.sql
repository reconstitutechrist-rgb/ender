-- Ender Row Level Security Policies
-- Run this after the initial schema migration

-- =====================================================
-- ENABLE RLS ON ALL TABLES
-- =====================================================
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_memory_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE implementation_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_conflicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE change_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE indexed_docs ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Check if user is a member of a project
CREATE OR REPLACE FUNCTION is_project_member(project_uuid UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM project_members 
    WHERE project_id = project_uuid 
    AND user_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get user's role in a project
CREATE OR REPLACE FUNCTION get_project_role(project_uuid UUID)
RETURNS TEXT AS $$
DECLARE
  user_role TEXT;
BEGIN
  SELECT role INTO user_role 
  FROM project_members 
  WHERE project_id = project_uuid 
  AND user_id = auth.uid();
  
  RETURN user_role;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Check if user has specific permission
CREATE OR REPLACE FUNCTION has_project_permission(project_uuid UUID, permission TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  user_role TEXT;
BEGIN
  user_role := get_project_role(project_uuid);
  
  IF user_role IS NULL THEN
    RETURN FALSE;
  END IF;
  
  -- Owner has all permissions
  IF user_role = 'owner' THEN
    RETURN TRUE;
  END IF;
  
  -- Admin permissions
  IF user_role = 'admin' AND permission NOT IN ('delete_project', 'transfer_ownership') THEN
    RETURN TRUE;
  END IF;
  
  -- Editor permissions
  IF user_role = 'editor' AND permission IN ('view', 'chat', 'create_tasks', 'approve_changes', 'add_memory', 'rollback') THEN
    RETURN TRUE;
  END IF;
  
  -- Viewer permissions
  IF user_role = 'viewer' AND permission = 'view' THEN
    RETURN TRUE;
  END IF;
  
  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- PROJECTS POLICIES
-- =====================================================
CREATE POLICY "Users can view projects they are members of"
  ON projects FOR SELECT
  USING (is_project_member(id));

CREATE POLICY "Users can create projects"
  ON projects FOR INSERT
  WITH CHECK (auth.uid() = created_by);

CREATE POLICY "Admins and owners can update projects"
  ON projects FOR UPDATE
  USING (has_project_permission(id, 'manage_settings'));

CREATE POLICY "Only owners can delete projects"
  ON projects FOR DELETE
  USING (has_project_permission(id, 'delete_project'));

-- =====================================================
-- PROJECT MEMBERS POLICIES
-- =====================================================
CREATE POLICY "Users can view members of their projects"
  ON project_members FOR SELECT
  USING (is_project_member(project_id));

CREATE POLICY "Admins and owners can add members"
  ON project_members FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'invite_members'));

CREATE POLICY "Admins and owners can update members"
  ON project_members FOR UPDATE
  USING (has_project_permission(project_id, 'invite_members'));

CREATE POLICY "Admins and owners can remove members"
  ON project_members FOR DELETE
  USING (has_project_permission(project_id, 'remove_members'));

-- =====================================================
-- PROJECT INVITATIONS POLICIES
-- =====================================================
CREATE POLICY "Users can view invitations for their projects"
  ON project_invitations FOR SELECT
  USING (is_project_member(project_id) OR email = (SELECT email FROM auth.users WHERE id = auth.uid()));

CREATE POLICY "Admins and owners can create invitations"
  ON project_invitations FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'invite_members'));

CREATE POLICY "Admins and owners can delete invitations"
  ON project_invitations FOR DELETE
  USING (has_project_permission(project_id, 'invite_members'));

-- =====================================================
-- PROJECT MEMORY POLICIES
-- =====================================================
CREATE POLICY "Members can view project memory"
  ON project_memory FOR SELECT
  USING (is_project_member(project_id));

CREATE POLICY "Editors and above can add memory"
  ON project_memory FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'add_memory'));

CREATE POLICY "Editors and above can update memory"
  ON project_memory FOR UPDATE
  USING (has_project_permission(project_id, 'add_memory'));

-- =====================================================
-- MEMORY EMBEDDINGS POLICIES
-- =====================================================
CREATE POLICY "Members can view memory embeddings"
  ON project_memory_embeddings FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM project_memory pm 
    WHERE pm.id = memory_id 
    AND is_project_member(pm.project_id)
  ));

CREATE POLICY "System can insert embeddings"
  ON project_memory_embeddings FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM project_memory pm 
    WHERE pm.id = memory_id 
    AND has_project_permission(pm.project_id, 'add_memory')
  ));

-- =====================================================
-- CONVERSATIONS POLICIES
-- =====================================================
CREATE POLICY "Members can view conversations"
  ON conversations FOR SELECT
  USING (is_project_member(project_id));

CREATE POLICY "Editors and above can create conversations"
  ON conversations FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'chat'));

CREATE POLICY "Editors and above can update conversations"
  ON conversations FOR UPDATE
  USING (has_project_permission(project_id, 'chat'));

-- =====================================================
-- MESSAGES POLICIES
-- =====================================================
CREATE POLICY "Members can view messages"
  ON messages FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM conversations c 
    WHERE c.id = conversation_id 
    AND is_project_member(c.project_id)
  ));

CREATE POLICY "Editors and above can create messages"
  ON messages FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM conversations c 
    WHERE c.id = conversation_id 
    AND has_project_permission(c.project_id, 'chat')
  ));

-- =====================================================
-- IMPLEMENTATION PLANS POLICIES
-- =====================================================
CREATE POLICY "Members can view plans"
  ON implementation_plans FOR SELECT
  USING (is_project_member(project_id));

CREATE POLICY "Editors and above can create plans"
  ON implementation_plans FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'create_tasks'));

CREATE POLICY "Editors and above can update plans"
  ON implementation_plans FOR UPDATE
  USING (has_project_permission(project_id, 'approve_changes'));

-- =====================================================
-- TASKS POLICIES
-- =====================================================
CREATE POLICY "Members can view tasks"
  ON tasks FOR SELECT
  USING (is_project_member(project_id));

CREATE POLICY "Editors and above can create tasks"
  ON tasks FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'create_tasks'));

CREATE POLICY "Editors and above can update tasks"
  ON tasks FOR UPDATE
  USING (has_project_permission(project_id, 'approve_changes'));

-- =====================================================
-- TASK CONFLICTS POLICIES
-- =====================================================
CREATE POLICY "Members can view task conflicts"
  ON task_conflicts FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM tasks t 
    WHERE t.id = task_a_id 
    AND is_project_member(t.project_id)
  ));

-- =====================================================
-- TASK TEMPLATES POLICIES
-- =====================================================
CREATE POLICY "Members can view templates"
  ON task_templates FOR SELECT
  USING (project_id IS NULL OR is_project_member(project_id));

CREATE POLICY "Admins and owners can create templates"
  ON task_templates FOR INSERT
  WITH CHECK (project_id IS NULL OR has_project_permission(project_id, 'manage_settings'));

CREATE POLICY "Admins and owners can update templates"
  ON task_templates FOR UPDATE
  USING (project_id IS NULL OR has_project_permission(project_id, 'manage_settings'));

-- =====================================================
-- CHANGE HISTORY POLICIES
-- =====================================================
CREATE POLICY "Members can view change history"
  ON change_history FOR SELECT
  USING (is_project_member(project_id));

CREATE POLICY "Editors and above can create changes"
  ON change_history FOR INSERT
  WITH CHECK (has_project_permission(project_id, 'approve_changes'));

CREATE POLICY "Editors and above can update changes (rollback)"
  ON change_history FOR UPDATE
  USING (has_project_permission(project_id, 'rollback'));

-- =====================================================
-- NOTIFICATIONS POLICIES
-- =====================================================
CREATE POLICY "Users can view their own notifications"
  ON notifications FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can update their own notifications"
  ON notifications FOR UPDATE
  USING (user_id = auth.uid());

CREATE POLICY "System can create notifications"
  ON notifications FOR INSERT
  WITH CHECK (TRUE);

-- =====================================================
-- USAGE RECORDS POLICIES
-- =====================================================
CREATE POLICY "Users can view their own usage"
  ON usage_records FOR SELECT
  USING (user_id = auth.uid() OR is_project_member(project_id));

CREATE POLICY "System can insert usage records"
  ON usage_records FOR INSERT
  WITH CHECK (TRUE);

-- =====================================================
-- BUDGET SETTINGS POLICIES
-- =====================================================
CREATE POLICY "Users can view their own budget settings"
  ON budget_settings FOR SELECT
  USING (user_id = auth.uid() OR (project_id IS NOT NULL AND has_project_permission(project_id, 'manage_settings')));

CREATE POLICY "Users can update their own budget settings"
  ON budget_settings FOR UPDATE
  USING (user_id = auth.uid() OR (project_id IS NOT NULL AND has_project_permission(project_id, 'manage_settings')));

CREATE POLICY "Users can insert their own budget settings"
  ON budget_settings FOR INSERT
  WITH CHECK (user_id = auth.uid() OR (project_id IS NOT NULL AND has_project_permission(project_id, 'manage_settings')));

-- =====================================================
-- USER API KEYS POLICIES
-- =====================================================
CREATE POLICY "Users can view their own API keys"
  ON user_api_keys FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert their own API keys"
  ON user_api_keys FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own API keys"
  ON user_api_keys FOR UPDATE
  USING (user_id = auth.uid());

CREATE POLICY "Users can delete their own API keys"
  ON user_api_keys FOR DELETE
  USING (user_id = auth.uid());

-- =====================================================
-- INDEXED DOCS POLICIES (Public read, admin write)
-- =====================================================
CREATE POLICY "Anyone can view indexed docs"
  ON indexed_docs FOR SELECT
  USING (TRUE);
