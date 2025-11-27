import type { BuiltinTemplate } from './template-engine';

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  {
    id: 'add-api-endpoint',
    name: 'Add API Endpoint',
    description: 'Create a new REST API endpoint with handler, validation, and types',
    prompts: [
      {
        key: 'method',
        label: 'HTTP Method',
        type: 'select',
        required: true,
        options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      },
      {
        key: 'path',
        label: 'Endpoint Path',
        type: 'text',
        required: true,
        placeholder: '/api/users/:id',
      },
      {
        key: 'description',
        label: 'Description',
        type: 'textarea',
        required: true,
        placeholder: 'Describe what this endpoint does',
      },
      {
        key: 'requiresAuth',
        label: 'Requires Authentication',
        type: 'select',
        required: true,
        options: ['yes', 'no'],
      },
      {
        key: 'requestBody',
        label: 'Request Body Schema (if applicable)',
        type: 'textarea',
        required: false,
        placeholder: 'Describe the request body fields',
      },
      {
        key: 'responseType',
        label: 'Response Type',
        type: 'textarea',
        required: true,
        placeholder: 'Describe what the endpoint returns',
      },
    ],
    defaultValues: {
      requiresAuth: 'yes',
    },
    generatePrompt: (values) => `Create a new ${values.method} endpoint at ${values.path}.

Description: ${values.description}

${values.requiresAuth === 'yes' ? 'This endpoint requires authentication.' : 'This is a public endpoint.'}

${values.requestBody ? `Request Body:\n${values.requestBody}` : ''}

Response: ${values.responseType}

Please generate:
1. Route handler with proper error handling
2. Request validation (if POST/PUT/PATCH)
3. TypeScript types for request/response
4. Unit tests`,
  },

  {
    id: 'create-react-component',
    name: 'Create React Component',
    description: 'Create a new React component with TypeScript and tests',
    prompts: [
      {
        key: 'name',
        label: 'Component Name',
        type: 'text',
        required: true,
        placeholder: 'UserProfile',
      },
      {
        key: 'type',
        label: 'Component Type',
        type: 'select',
        required: true,
        options: ['functional', 'class'],
      },
      {
        key: 'description',
        label: 'Description',
        type: 'textarea',
        required: true,
        placeholder: 'What does this component do?',
      },
      {
        key: 'props',
        label: 'Props',
        type: 'textarea',
        required: false,
        placeholder: 'List the props this component accepts',
      },
      {
        key: 'state',
        label: 'State (if any)',
        type: 'textarea',
        required: false,
        placeholder: 'Describe any state this component manages',
      },
      {
        key: 'styling',
        label: 'Styling Approach',
        type: 'select',
        required: true,
        options: ['tailwind', 'css-modules', 'styled-components', 'none'],
      },
    ],
    defaultValues: {
      type: 'functional',
      styling: 'tailwind',
    },
    generatePrompt: (values) => `Create a ${values.type} React component named ${values.name}.

Description: ${values.description}

${values.props ? `Props:\n${values.props}` : 'No props required.'}

${values.state ? `State:\n${values.state}` : ''}

Styling: ${values.styling}

Please generate:
1. The component file with proper TypeScript types
2. Props interface
3. ${values.styling !== 'none' ? 'Styles using ' + values.styling : ''}
4. Basic unit tests`,
  },

  {
    id: 'refactor-function',
    name: 'Refactor Function',
    description: 'Refactor an existing function for better readability, performance, or maintainability',
    prompts: [
      {
        key: 'filePath',
        label: 'File Path',
        type: 'file',
        required: true,
      },
      {
        key: 'functionName',
        label: 'Function Name',
        type: 'text',
        required: true,
        placeholder: 'processUserData',
      },
      {
        key: 'goals',
        label: 'Refactoring Goals',
        type: 'multiselect',
        required: true,
        options: [
          'Improve readability',
          'Improve performance',
          'Add error handling',
          'Split into smaller functions',
          'Add type safety',
          'Remove duplication',
        ],
      },
      {
        key: 'context',
        label: 'Additional Context',
        type: 'textarea',
        required: false,
        placeholder: 'Any additional context about the refactoring',
      },
    ],
    defaultValues: {},
    generatePrompt: (values) => `Refactor the function "${values.functionName}" in ${values.filePath}.

Goals:
${(values.goals as string[]).map(g => `- ${g}`).join('\n')}

${values.context ? `Additional context: ${values.context}` : ''}

Please:
1. Analyze the current implementation
2. Propose improvements that meet the stated goals
3. Generate the refactored code
4. Explain the changes made
5. Ensure all existing functionality is preserved`,
  },

  {
    id: 'fix-bug',
    name: 'Fix Bug',
    description: 'Diagnose and fix a bug in the codebase',
    prompts: [
      {
        key: 'description',
        label: 'Bug Description',
        type: 'textarea',
        required: true,
        placeholder: 'Describe the bug and how to reproduce it',
      },
      {
        key: 'expectedBehavior',
        label: 'Expected Behavior',
        type: 'textarea',
        required: true,
        placeholder: 'What should happen instead?',
      },
      {
        key: 'affectedFiles',
        label: 'Affected Files (if known)',
        type: 'textarea',
        required: false,
        placeholder: 'List files that might be related',
      },
      {
        key: 'errorMessage',
        label: 'Error Message (if any)',
        type: 'textarea',
        required: false,
        placeholder: 'Paste any error messages',
      },
    ],
    defaultValues: {},
    generatePrompt: (values) => `Fix the following bug:

Bug Description:
${values.description}

Expected Behavior:
${values.expectedBehavior}

${values.affectedFiles ? `Potentially Affected Files:\n${values.affectedFiles}` : ''}

${values.errorMessage ? `Error Message:\n${values.errorMessage}` : ''}

Please:
1. Identify the root cause
2. Explain why the bug occurs
3. Propose a fix
4. Generate the corrected code
5. Suggest any tests to prevent regression`,
  },

  {
    id: 'add-database-table',
    name: 'Add Database Table',
    description: 'Create a new database table with migration and model',
    prompts: [
      {
        key: 'tableName',
        label: 'Table Name',
        type: 'text',
        required: true,
        placeholder: 'user_preferences',
      },
      {
        key: 'description',
        label: 'Description',
        type: 'textarea',
        required: true,
        placeholder: 'What data does this table store?',
      },
      {
        key: 'columns',
        label: 'Columns',
        type: 'textarea',
        required: true,
        placeholder: 'List columns with their types (e.g., name: string, age: number)',
      },
      {
        key: 'relations',
        label: 'Relations',
        type: 'textarea',
        required: false,
        placeholder: 'Describe relationships to other tables',
      },
      {
        key: 'indexes',
        label: 'Indexes',
        type: 'textarea',
        required: false,
        placeholder: 'Which columns should be indexed?',
      },
    ],
    defaultValues: {},
    generatePrompt: (values) => `Create a new database table "${values.tableName}".

Description: ${values.description}

Columns:
${values.columns}

${values.relations ? `Relations:\n${values.relations}` : ''}

${values.indexes ? `Indexes:\n${values.indexes}` : ''}

Please generate:
1. SQL migration file
2. TypeScript model/type
3. Repository with CRUD operations
4. RLS policies (if using Supabase)`,
  },

  {
    id: 'write-tests',
    name: 'Write Tests',
    description: 'Write unit or integration tests for existing code',
    prompts: [
      {
        key: 'filePath',
        label: 'File to Test',
        type: 'file',
        required: true,
      },
      {
        key: 'testType',
        label: 'Test Type',
        type: 'select',
        required: true,
        options: ['unit', 'integration', 'e2e'],
      },
      {
        key: 'functions',
        label: 'Functions to Test',
        type: 'textarea',
        required: false,
        placeholder: 'Specific functions to test (leave blank to test all)',
      },
      {
        key: 'scenarios',
        label: 'Test Scenarios',
        type: 'textarea',
        required: false,
        placeholder: 'Specific scenarios to cover',
      },
    ],
    defaultValues: {
      testType: 'unit',
    },
    generatePrompt: (values) => `Write ${values.testType} tests for ${values.filePath}.

${values.functions ? `Functions to test:\n${values.functions}` : 'Test all exported functions.'}

${values.scenarios ? `Specific scenarios:\n${values.scenarios}` : ''}

Please generate:
1. Test file with proper setup/teardown
2. Tests for happy path
3. Tests for error cases
4. Edge case tests
5. Mocks for external dependencies (if needed)`,
  },

  {
    id: 'add-documentation',
    name: 'Add Documentation',
    description: 'Generate documentation for code',
    prompts: [
      {
        key: 'docType',
        label: 'Documentation Type',
        type: 'select',
        required: true,
        options: ['jsdoc', 'readme', 'api-docs', 'architecture'],
      },
      {
        key: 'target',
        label: 'Target (file/folder/feature)',
        type: 'text',
        required: true,
        placeholder: 'src/services/auth.ts',
      },
      {
        key: 'audience',
        label: 'Target Audience',
        type: 'select',
        required: true,
        options: ['developers', 'end-users', 'both'],
      },
      {
        key: 'details',
        label: 'Additional Details',
        type: 'textarea',
        required: false,
        placeholder: 'Any specific aspects to document',
      },
    ],
    defaultValues: {
      audience: 'developers',
    },
    generatePrompt: (values) => `Generate ${values.docType} documentation for ${values.target}.

Target audience: ${values.audience}

${values.details ? `Focus on:\n${values.details}` : ''}

Please generate comprehensive documentation including:
1. Overview/description
2. Usage examples
3. API reference (if applicable)
4. Common pitfalls/gotchas`,
  },
];
