import { isInsideProject, sandboxDropPath } from '../domain/dropped-file';
import type { SandboxProvider } from '../ports/sandbox-provider';

export interface DropFiles {
  sandboxName: string;
  projectPath: string;
  paths: readonly string[];
}

// Resolves with the paths the agent can open: project files the sandbox has as is (same path there),
// others copied into it. A clone lacks the ignored and uncommitted ones. Rejects if any copy fails, so nothing partial gets typed.
export async function dropFiles(
  deps: { sandbox: SandboxProvider; uniqueId: () => string },
  { sandboxName, projectPath, paths }: DropFiles,
): Promise<string[]> {
  const cloned = paths.some((path) => isInsideProject(projectPath, path)) && (await deps.sandbox.isCloned({ name: sandboxName, projectPath }));
  return Promise.all(
    paths.map(async (hostPath) => {
      if (isInsideProject(projectPath, hostPath) && (!cloned || (await deps.sandbox.fileExists({ sandboxName, path: hostPath })))) return hostPath;
      const sandboxPath = sandboxDropPath(deps.uniqueId(), hostPath);
      await deps.sandbox.copyIn({ sandboxName, hostPath, sandboxPath });
      return sandboxPath;
    }),
  );
}
