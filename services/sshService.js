const { exec } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

/**
 * Execute command on remote server via SSH or local script runner
 * @param {object} params
 * @param {string} params.host - Server IP or domain
 * @param {string} params.username - SSH username (e.g., ubuntu, ec2-user, root)
 * @param {string} [params.privateKey] - SSH Private Key string
 * @param {string} [params.password] - SSH password if using pass auth
 * @param {number} [params.port=22] - SSH port
 * @param {string} params.command - Command to execute on remote server
 * @returns {Promise<{success: boolean, stdout: string, stderr: string, error?: string}>}
 */
async function executeSSHCommand({ host, username, privateKey, password, port = 22, command }) {
  return new Promise((resolve) => {
    if (!host || !username || !command) {
      return resolve({
        success: false,
        stdout: "",
        stderr: "",
        error: "Host, username, and command are required for SSH execution."
      });
    }

    let keyFilePath = null;
    let sshCmd = "";

    try {
      if (privateKey) {
        // Save private key temporarily in temp directory securely
        const tmpDir = os.tmpdir();
        keyFilePath = path.join(tmpDir, `aws_key_${Date.now()}_${Math.random().toString(36).substring(7)}.pem`);
        fs.writeFileSync(keyFilePath, privateKey.trim() + "\n", { mode: 0o600 });

        sshCmd = `ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -i "${keyFilePath}" -p ${port} ${username}@${host} "${command.replace(/"/g, '\\"')}"`;
      } else if (password) {
        // If password authentication is provided, use sshpass if available or basic command
        sshCmd = `sshpass -p "${password.replace(/"/g, '\\"')}" ssh -o StrictHostKeyChecking=no -p ${port} ${username}@${host} "${command.replace(/"/g, '\\"')}"`;
      } else {
        sshCmd = `ssh -o StrictHostKeyChecking=no -p ${port} ${username}@${host} "${command.replace(/"/g, '\\"')}"`;
      }

      exec(sshCmd, { timeout: 60000 }, (error, stdout, stderr) => {
        // Clean up temp key file if created
        if (keyFilePath && fs.existsSync(keyFilePath)) {
          try { fs.unlinkSync(keyFilePath); } catch (e) {}
        }

        if (error) {
          resolve({
            success: false,
            stdout: stdout || "",
            stderr: stderr || "",
            error: error.message
          });
        } else {
          resolve({
            success: true,
            stdout: stdout.trim(),
            stderr: stderr.trim()
          });
        }
      });
    } catch (err) {
      if (keyFilePath && fs.existsSync(keyFilePath)) {
        try { fs.unlinkSync(keyFilePath); } catch (e) {}
      }
      resolve({
        success: false,
        stdout: "",
        stderr: "",
        error: err.message
      });
    }
  });
}

module.exports = {
  executeSSHCommand
};
