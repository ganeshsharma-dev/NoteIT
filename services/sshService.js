const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

// Values may not start with "-", so none of them can be read as an ssh option.
const HOST = /^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/;
const USER = /^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/;

/**
 * Execute a command on a remote server over SSH. The command runs on the remote server only:
 * nothing is passed through a shell on this machine.
 * @returns {Promise<{success: boolean, stdout: string, stderr: string, error?: string}>}
 */
async function executeSSHCommand({ host, username, privateKey, password, port = 22, command }) {
  const portNumber = Number(port);
  if (!HOST.test(host || "") || !USER.test(username || "") || !command ||
      !Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    return { success: false, stdout: "", stderr: "", error: "A valid host, username, port and command are required." };
  }

  let keyDir = null;
  let program = "ssh";
  const env = { ...process.env };
  const args = ["-o", "StrictHostKeyChecking=accept-new", "-p", String(portNumber)];

  try {
    if (privateKey) {
      // The key is written to a private temporary folder and removed afterwards.
      keyDir = fs.mkdtempSync(path.join(os.tmpdir(), "noteit-key-"));
      const keyFile = path.join(keyDir, "key.pem");
      fs.writeFileSync(keyFile, privateKey.trim() + "\n", { mode: 0o600 });
      args.push("-o", "BatchMode=yes", "-i", keyFile);
    } else if (password) {
      // sshpass reads the password from the environment, not the process list.
      program = "sshpass";
      env.SSHPASS = password;
      args.unshift("-e", "ssh");
    }
    args.push("--", `${username}@${host}`, String(command));

    return await new Promise((resolve) => {
      execFile(program, args, { env, timeout: 60000 }, (error, stdout, stderr) => {
        resolve({
          success: !error,
          stdout: (stdout || "").trim(),
          stderr: (stderr || "").trim(),
          ...(error && { error: "SSH command failed" }),
        });
      });
    });
  } catch (err) {
    return { success: false, stdout: "", stderr: "", error: err.message };
  } finally {
    if (keyDir) fs.rmSync(keyDir, { recursive: true, force: true });
  }
}

module.exports = {
  executeSSHCommand
};
