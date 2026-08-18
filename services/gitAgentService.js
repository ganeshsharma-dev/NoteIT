const { exec } = require("child_process");
const fs = require("fs");
const path = require("path");

const SANDBOX_DIR = path.join(__dirname, "../workspace-sandbox");

// Ensure workspace directory exists
if (!fs.existsSync(SANDBOX_DIR)) {
  fs.mkdirSync(SANDBOX_DIR, { recursive: true });
}

/**
 * Helper to run shell command inside a specific working directory
 */
function runShell(command, cwd) {
  return new Promise((resolve) => {
    exec(command, { cwd, maxBuffer: 10 * 1024 * 1024, timeout: 120000 }, (error, stdout, stderr) => {
      if (error) {
        resolve({ success: false, stdout: stdout || "", stderr: stderr || "", error: error.message });
      } else {
        resolve({ success: true, stdout: stdout.trim(), stderr: stderr.trim() });
      }
    });
  });
}

/**
 * Format authenticated GitHub URL using PAT token
 */
function getAuthRepoUrl(repoUrl, githubToken) {
  if (!githubToken) return repoUrl;
  let cleanUrl = repoUrl.replace(/^https?:\/\//, "");
  // Remove existing auth in URL if present
  if (cleanUrl.includes("@")) {
    cleanUrl = cleanUrl.split("@")[1];
  }
  return `https://${githubToken}@${cleanUrl}`;
}

/**
 * Clone or pull target repository into sandbox
 */
async function syncRepository({ repoUrl, githubToken, branch = "main" }) {
  const repoName = repoUrl.split("/").pop().replace(/\.git$/, "");
  const targetDir = path.join(SANDBOX_DIR, repoName);
  const authUrl = getAuthRepoUrl(repoUrl, githubToken);

  if (!fs.existsSync(targetDir)) {
    // Clone repo
    const cloneRes = await runShell(`git clone -b ${branch} "${authUrl}" "${targetDir}"`, SANDBOX_DIR);
    if (!cloneRes.success) {
      // Try default branch clone if specified branch fails
      const fallbackClone = await runShell(`git clone "${authUrl}" "${targetDir}"`, SANDBOX_DIR);
      if (!fallbackClone.success) {
        return { success: false, error: `Failed to clone repo: ${fallbackClone.stderr || fallbackClone.error}` };
      }
    }
  } else {
    // Fetch and pull latest changes
    await runShell(`git remote set-url origin "${authUrl}"`, targetDir);
    await runShell(`git fetch origin`, targetDir);
    await runShell(`git checkout ${branch} || git checkout -b ${branch}`, targetDir);
    await runShell(`git pull origin ${branch}`, targetDir);
  }

  return { success: true, repoPath: targetDir, repoName };
}

/**
 * Modify or create a file in the repository workspace
 */
async function modifyRepoFile({ repoName, relativeFilePath, content }) {
  const repoPath = path.join(SANDBOX_DIR, repoName);
  if (!fs.existsSync(repoPath)) {
    return { success: false, error: `Repository ${repoName} is not synced in workspace.` };
  }

  const fullPath = path.join(repoPath, relativeFilePath);
  const parentDir = path.dirname(fullPath);

  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }

  fs.writeFileSync(fullPath, content, "utf8");
  return { success: true, filePath: relativeFilePath };
}

/**
 * Commit and push changes to GitHub
 */
async function commitAndPushRepo({ repoName, commitMessage, branch = "main", authorName = "NoteIT AI Agent", authorEmail = "ai@noteit.co.in" }) {
  const repoPath = path.join(SANDBOX_DIR, repoName);
  if (!fs.existsSync(repoPath)) {
    return { success: false, error: `Repository ${repoName} does not exist in workspace.` };
  }

  // Configure git author
  await runShell(`git config user.name "${authorName}"`, repoPath);
  await runShell(`git config user.email "${authorEmail}"`, repoPath);

  // Stage changes
  const addRes = await runShell(`git add -A`, repoPath);
  if (!addRes.success) {
    return { success: false, error: `Git add failed: ${addRes.stderr}` };
  }

  // Check if there are changes to commit
  const statusRes = await runShell(`git status --porcelain`, repoPath);
  if (!statusRes.stdout) {
    return { success: true, message: "No new changes detected to commit." };
  }

  // Commit
  const safeMsg = commitMessage.replace(/"/g, '\\"');
  const commitRes = await runShell(`git commit -m "${safeMsg}"`, repoPath);
  if (!commitRes.success) {
    return { success: false, error: `Git commit failed: ${commitRes.stderr}` };
  }

  // Push
  const pushRes = await runShell(`git push origin ${branch}`, repoPath);
  if (!pushRes.success) {
    return { success: false, error: `Git push failed: ${pushRes.stderr || pushRes.error}` };
  }

  return { success: true, message: `Successfully committed and pushed changes to branch '${branch}'.`, stdout: pushRes.stdout };
}

/**
 * List files in repository workspace
 */
async function listRepoFiles({ repoName }) {
  const repoPath = path.join(SANDBOX_DIR, repoName);
  if (!fs.existsSync(repoPath)) {
    return { success: false, error: `Repository ${repoName} is not synced.` };
  }

  const statusRes = await runShell(`git ls-files`, repoPath);
  if (!statusRes.success) {
    return { success: false, error: statusRes.stderr };
  }

  const files = statusRes.stdout.split("\n").filter(Boolean);
  return { success: true, files };
}

module.exports = {
  syncRepository,
  modifyRepoFile,
  commitAndPushRepo,
  listRepoFiles
};
