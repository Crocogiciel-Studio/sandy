// What a new sandbox works on: the project folder itself, or a private Git clone of it. Fixed when it is created.
export type WorkspaceMode = 'mounted' | 'cloned';

export const isWorkspaceMode = (value: unknown): value is WorkspaceMode => value === 'mounted' || value === 'cloned';
