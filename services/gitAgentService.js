const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const SANDBOX_DIR = path.join(__dirname, "../workspace-sandbox");

// Arguments are passed as a list, never through a shell, so they cannot add commands.
function runGit(args, cwd, githubToken) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  if (githubToken) {
    // Passed through the environment so the token is not stored in .git/config or shown in output.
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.https://github.com/.extraheader";
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${Buffer.from(`x-access-token:${githubToken}`).toString("base64")}`;
  }
  const safeArgs = ["-c", "core.hooksPath=/dev/null", ...args];

  return new Promise((resolve) => {
    execFile("git", safeArgs, { cwd, env, maxBuffer: 10 * 1024 * 1024, timeout: 120000 }, (error, stdout, stderr) => {
      resolve({ success: !error, stdout: (stdout || "").trim(), stderr: (stderr || "").trim() });
    });
  });
}

const REPO_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/([A-Za-z0-9_-][A-Za-z0-9_.-]*?)(\.git)?\/?$/;
const BRANCH = /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,100}$/;
const REPO_NAME = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,100}$/;

// Each user has a separate folder of repositories.
const userDir = (userId) => path.join(SANDBOX_DIR, String(userId));

function repoDir(userId, repoName) {
  if (typeof repoName !== "string" || !REPO_NAME.test(repoName)) return null;
  const dir = path.join(userDir(userId), repoName);
  return fs.existsSync(dir) ? dir : null;
}

// Refuses paths that leave the repository, reach into .git, or go through a symbolic link.
function safeFilePath(repoPath, relativeFilePath) {
  if (typeof relativeFilePath !== "string" || !relativeFilePath) return null;
  const fullPath = path.resolve(repoPath, relativeFilePath);
  const parts = path.relative(repoPath, fullPath).split(path.sep);
  if (!parts[0] || parts[0] === ".." || parts.some((p) => p.toLowerCase() === ".git")) return null;

  let current = repoPath;
  for (const part of parts) {
    current = path.join(current, part);
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
  }
  return fullPath;
}

async function syncRepository({ userId, repoUrl, githubToken, branch = "main" }) {
  const match = typeof repoUrl === "string" && repoUrl.match(REPO_URL);
  if (!match) return { success: false, error: "Only https://github.com/<owner>/<repository> URLs are allowed." };
  if (!BRANCH.test(branch)) return { success: false, error: "Invalid branch name." };

  const repoName = match[1];
  const base = userDir(userId);
  const targetDir = path.join(base, repoName);
  fs.mkdirSync(base, { recursive: true });

  if (!fs.existsSync(targetDir)) {
    let result = await runGit(["clone", "--branch", branch, "--", repoUrl, targetDir], base, githubToken);
    if (!result.success) result = await runGit(["clone", "--", repoUrl, targetDir], base, githubToken);
    if (!result.success) return { success: false, error: `Failed to clone repo: ${result.stderr}` };
  } else {
    await runGit(["remote", "set-url", "origin", repoUrl], targetDir);
    await runGit(["fetch", "origin"], targetDir, githubToken);
    const checkout = await runGit(["checkout", branch, "--"], targetDir);
    if (!checkout.success) await runGit(["checkout", "-b", branch], targetDir);
    await runGit(["pull", "origin", branch], targetDir, githubToken);
  }

  return { success: true, repoName };
}

async function modifyRepoFile({ userId, repoName, relativeFilePath, content }) {
  const repoPath = repoDir(userId, repoName);
  if (!repoPath) return { success: false, error: "Repository is not synced in workspace." };

  const fullPath = safeFilePath(repoPath, relativeFilePath);
  if (!fullPath || typeof content !== "string") return { success: false, error: "That file path is not allowed." };

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
  return { success: true, filePath: relativeFilePath };
}

async function commitAndPushRepo({ userId, githubToken, repoName, commitMessage, branch = "main" }) {
  const repoPath = repoDir(userId, repoName);
  if (!repoPath) return { success: false, error: "Repository does not exist in workspace." };
  if (!BRANCH.test(branch)) return { success: false, error: "Invalid branch name." };

  const add = await runGit(["add", "-A"], repoPath);
  if (!add.success) return { success: false, error: `Git add failed: ${add.stderr}` };

  const status = await runGit(["status", "--porcelain"], repoPath);
  if (!status.stdout) return { success: true, message: "No new changes detected to commit." };

  const author = ["-c", "user.name=NoteIT AI Agent", "-c", "user.email=ai@noteit.co.in"];
  const commit = await runGit([...author, "commit", "-m", String(commitMessage)], repoPath);
  if (!commit.success) return { success: false, error: `Git commit failed: ${commit.stderr}` };

  const push = await runGit(["push", "origin", branch], repoPath, githubToken);
  if (!push.success) return { success: false, error: `Git push failed: ${push.stderr}` };

  return { success: true, message: `Successfully committed and pushed changes to branch '${branch}'.`, stdout: push.stdout };
}

async function listRepoFiles({ userId, repoName }) {
  const repoPath = repoDir(userId, repoName);
  if (!repoPath) return { success: false, error: "Repository is not synced." };

  const result = await runGit(["ls-files"], repoPath);
  if (!result.success) return { success: false, error: result.stderr };
  return { success: true, files: result.stdout.split("\n").filter(Boolean) };
}

module.exports = { syncRepository, modifyRepoFile, commitAndPushRepo, listRepoFiles };
