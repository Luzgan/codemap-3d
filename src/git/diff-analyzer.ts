import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import type { ChangedFile, LineRange } from "../core/types.js";

const execFileAsync = promisify(execFile);

export async function detectBaseBranch(repoRoot: string): Promise<string> {
  for (const branch of ["main", "master"]) {
    try {
      await execFileAsync("git", ["rev-parse", "--verify", branch], {
        cwd: repoRoot,
      });
      return branch;
    } catch {
      // branch doesn't exist, try next
    }
  }
  return "HEAD~1";
}

export async function validateGitRepo(repoRoot: string): Promise<void> {
  try {
    await execFileAsync("git", ["rev-parse", "--git-dir"], {
      cwd: repoRoot,
    });
  } catch {
    throw new GitError(
      `${repoRoot} is not inside a git repository. The blast command requires git to detect changes.`,
    );
  }
}

export async function getChangedFiles(
  repoRoot: string,
  baseBranch?: string,
): Promise<ChangedFile[]> {
  const base = baseBranch ?? (await detectBaseBranch(repoRoot));
  const diffRef = base === "HEAD~1" ? base : `${base}...HEAD`;

  const { stdout } = await execFileAsync(
    "git",
    ["diff", "--name-only", "--diff-filter=ACMR", diffRef],
    { cwd: repoRoot },
  );

  const filePaths = stdout.trim().split("\n").filter(Boolean);
  const changedFiles: ChangedFile[] = [];

  for (const relativePath of filePaths) {
    const lineRanges = await getChangedLineRanges(repoRoot, relativePath, base);
    changedFiles.push({ relativePath, lineRanges });
  }

  return changedFiles;
}

export async function getChangedLineRanges(
  repoRoot: string,
  filePath: string,
  baseBranch: string,
): Promise<LineRange[]> {
  const diffRef = baseBranch === "HEAD~1" ? baseBranch : `${baseBranch}...HEAD`;

  const { stdout } = await execFileAsync(
    "git",
    ["diff", "-U0", diffRef, "--", filePath],
    { cwd: repoRoot },
  );

  return parseHunkHeaders(stdout);
}

export function parseHunkHeaders(diffOutput: string): LineRange[] {
  const ranges: LineRange[] = [];
  const hunkPattern = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm;

  let match: RegExpExecArray | null;
  while ((match = hunkPattern.exec(diffOutput)) !== null) {
    const startLine = parseInt(match[1], 10);
    const count = match[2] !== undefined ? parseInt(match[2], 10) : 1;

    // count === 0 means pure deletion at this position, no new lines to highlight
    if (count === 0) continue;

    ranges.push({
      startLine,
      endLine: startLine + count - 1,
    });
  }

  return ranges;
}

export class GitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitError";
  }
}
