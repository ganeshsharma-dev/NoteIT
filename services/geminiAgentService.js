const https = require("https");
const Credential = require("../models/credential");
const { decrypt } = require("./encryptionService");
const { syncRepository, modifyRepoFile, commitAndPushRepo, listRepoFiles } = require("./gitAgentService");
const { sendTelegramMessage } = require("./telegramService");
const { executeSSHCommand } = require("./sshService");

/**
 * Perform HTTPS POST request to Gemini AI REST API
 */
function callGeminiAPI(apiKey, payload) {
  return new Promise((resolve, reject) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`;
    const data = JSON.stringify(payload);

    const req = https.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          "Content-Length": Buffer.byteLength(data)
        },
        timeout: 60000
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            const parsed = JSON.parse(body);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error?.message || `Gemini API HTTP Error ${res.statusCode}`));
            }
          } catch (e) {
            reject(new Error("Failed to parse Gemini API response: " + e.message));
          }
        });
      }
    );

    req.on("error", (err) => reject(err));
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Gemini API request timed out after 60s"));
    });

    req.write(data);
    req.end();
  });
}

/**
 * Gemini Tool Declaration Schemas for Function Calling
 */
const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "list_credentials",
        description: "List all user integrations, repos, AWS servers, Telegram bots, and GitHub tokens stored in vault.",
        parameters: { type: "OBJECT", properties: {} }
      },
      {
        name: "sync_github_repository",
        description: "Clone or pull latest code of a registered GitHub repository into the agent workspace.",
        parameters: {
          type: "OBJECT",
          properties: {
            repoNameOrUrl: { type: "STRING", description: "Name or URL of registered repository" },
            branch: { type: "STRING", description: "Target git branch, defaults to main" }
          },
          required: ["repoNameOrUrl"]
        }
      },
      {
        name: "list_repo_files",
        description: "List files inside a synced repository workspace.",
        parameters: {
          type: "OBJECT",
          properties: {
            repoName: { type: "STRING", description: "Name of repository" }
          },
          required: ["repoName"]
        }
      },
      {
        name: "edit_repo_file",
        description: "Modify or create a code file in a repository workspace.",
        parameters: {
          type: "OBJECT",
          properties: {
            repoName: { type: "STRING", description: "Name of repository" },
            relativeFilePath: { type: "STRING", description: "Relative file path inside repository, e.g. server.js or src/index.js" },
            content: { type: "STRING", description: "Complete file content to write" }
          },
          required: ["repoName", "relativeFilePath", "content"]
        }
      },
      {
        name: "commit_and_push_repo",
        description: "Stage, commit, and push changes to target GitHub repository.",
        parameters: {
          type: "OBJECT",
          properties: {
            repoName: { type: "STRING", description: "Name of repository" },
            commitMessage: { type: "STRING", description: "Clear descriptive commit message" },
            branch: { type: "STRING", description: "Target branch, default is main" }
          },
          required: ["repoName", "commitMessage"]
        }
      },
      {
        name: "send_telegram_notification",
        description: "Send status updates or notifications to Telegram chat using registered bot.",
        parameters: {
          type: "OBJECT",
          properties: {
            message: { type: "STRING", description: "Text or HTML formatted message to send" }
          },
          required: ["message"]
        }
      },
      {
        name: "run_aws_deployment_command",
        description: "Run shell or deployment command on target AWS / Remote Server via SSH.",
        parameters: {
          type: "OBJECT",
          properties: {
            serverNameOrHost: { type: "STRING", description: "Name or IP host of registered AWS server" },
            command: { type: "STRING", description: "Shell command to run on server, e.g. 'git pull && pm2 restart server'" }
          },
          required: ["serverNameOrHost", "command"]
        }
      }
    ]
  }
];

/**
 * Execute Gemini Agent prompt with user vault credentials and function calling loop
 */
async function runGeminiAgent({ userId, userPrompt, history = [] }) {
  // 1. Fetch user credentials from DB
  const credentials = await Credential.find({ userId });

  let geminiApiKey = process.env.GEMINI_API_KEY; // Fallback to env if set
  let githubToken = null;
  let telegramConfig = null;
  let awsServers = [];
  let repositories = [];

  const credentialSummaryList = [];

  for (const cred of credentials) {
    try {
      const decryptedSecret = decrypt(cred.encryptedData, cred.iv, cred.tag);
      if (cred.type === "gemini") {
        geminiApiKey = typeof decryptedSecret === "object" ? decryptedSecret.apiKey : decryptedSecret;
      } else if (cred.type === "github") {
        githubToken = typeof decryptedSecret === "object" ? decryptedSecret.token : decryptedSecret;
        credentialSummaryList.push(`- GitHub Token: ${cred.name}`);
      } else if (cred.type === "telegram") {
        const botToken = typeof decryptedSecret === "object" ? decryptedSecret.botToken : decryptedSecret;
        const chatId = cred.metadata?.chatId || (typeof decryptedSecret === "object" ? decryptedSecret.chatId : null);
        telegramConfig = { botToken, chatId };
        credentialSummaryList.push(`- Telegram Bot: ${cred.name} (Chat ID: ${chatId})`);
      } else if (cred.type === "aws") {
        const sec = typeof decryptedSecret === "object" ? decryptedSecret : { privateKey: decryptedSecret };
        awsServers.push({
          name: cred.name,
          host: cred.metadata?.host,
          username: cred.metadata?.username || "ubuntu",
          port: cred.metadata?.port || 22,
          privateKey: sec.privateKey,
          password: sec.password
        });
        credentialSummaryList.push(`- AWS Server: ${cred.name} (${cred.metadata?.host})`);
      } else if (cred.type === "repository") {
        const repoUrl = cred.metadata?.url || (typeof decryptedSecret === "object" ? decryptedSecret.url : decryptedSecret);
        repositories.push({
          name: cred.name,
          url: repoUrl,
          branch: cred.metadata?.defaultBranch || "main"
        });
        credentialSummaryList.push(`- Repository: ${cred.name} (${repoUrl})`);
      }
    } catch (e) {
      console.error(`Error decrypting credential ${cred._id}:`, e.message);
    }
  }

  if (!geminiApiKey) {
    return {
      response: "⚠️ **Gemini API Key missing.** Please add your Gemini API Key in the Integration Vault settings first.",
      toolCallsPerformed: []
    };
  }

  // Build Conversation Messages
  const contents = [];

  // System context prompt
  const systemInstruction = `You are NoteIT AI Developer Agent powered by Gemini. You have access to user GitHub repositories, AWS servers, Telegram bots, and codebase tools.
Current Registered Integrations:
${credentialSummaryList.length ? credentialSummaryList.join("\n") : "No integrations configured yet."}

When asked to update code or deploy:
1. Sync target repo first if needed.
2. Edit required files accurately.
3. Commit and push changes to GitHub.
4. Notify Telegram chat of updates if Telegram bot is available.
5. Trigger AWS server deployment if requested.`;

  // Attach history if provided
  for (const msg of history) {
    contents.push({
      role: msg.role === "model" ? "model" : "user",
      parts: [{ text: msg.content }]
    });
  }

  contents.push({
    role: "user",
    parts: [{ text: `${systemInstruction}\n\nUser Request: ${userPrompt}` }]
  });

  const toolCallsPerformed = [];
  let iterations = 0;
  const maxIterations = 5;

  while (iterations < maxIterations) {
    iterations++;

    const payload = {
      contents: contents,
      tools: GEMINI_TOOLS
    };

    let apiResult;
    try {
      apiResult = await callGeminiAPI(geminiApiKey, payload);
    } catch (err) {
      return {
        response: `❌ Gemini AI API Error: ${err.message}`,
        toolCallsPerformed
      };
    }

    const candidate = apiResult.candidates?.[0];
    if (!candidate) {
      return { response: "No response generated by Gemini AI.", toolCallsPerformed };
    }

    const part = candidate.content?.parts?.[0];

    // Check if Gemini requested Function Call
    if (part?.functionCall) {
      const call = part.functionCall;
      const fnName = call.name;
      const fnArgs = call.args || {};

      let toolResult = null;

      if (fnName === "list_credentials") {
        toolResult = {
          repositories: repositories.map(r => ({ name: r.name, url: r.url })),
          awsServers: awsServers.map(s => ({ name: s.name, host: s.host, username: s.username })),
          telegramConfigured: Boolean(telegramConfig),
          githubTokenConfigured: Boolean(githubToken)
        };
      } else if (fnName === "sync_github_repository") {
        const repoObj = repositories.find(r => r.name.toLowerCase() === String(fnArgs.repoNameOrUrl).toLowerCase() || r.url === fnArgs.repoNameOrUrl);
        // Only repositories saved in the vault: the GitHub token is sent to whatever URL is used.
        toolResult = !repoObj ? { success: false, error: "That repository is not registered in the vault." }
          : await syncRepository({
          userId,
          repoUrl: repoObj.url,
          githubToken: githubToken,
          branch: fnArgs.branch || repoObj.branch || "main"
        });
      } else if (fnName === "list_repo_files") {
        toolResult = await listRepoFiles({ userId, repoName: fnArgs.repoName });
      } else if (fnName === "edit_repo_file") {
        toolResult = await modifyRepoFile({
          userId,
          repoName: fnArgs.repoName,
          relativeFilePath: fnArgs.relativeFilePath,
          content: fnArgs.content
        });
      } else if (fnName === "commit_and_push_repo") {
        toolResult = await commitAndPushRepo({
          userId,
          githubToken,
          repoName: fnArgs.repoName,
          commitMessage: fnArgs.commitMessage,
          branch: fnArgs.branch || "main"
        });
      } else if (fnName === "send_telegram_notification") {
        if (!telegramConfig) {
          toolResult = { success: false, error: "Telegram bot is not configured in vault." };
        } else {
          toolResult = await sendTelegramMessage(telegramConfig.botToken, telegramConfig.chatId, fnArgs.message);
        }
      } else if (fnName === "run_aws_deployment_command") {
        const server = awsServers.find(s => s.name.toLowerCase() === fnArgs.serverNameOrHost.toLowerCase() || s.host === fnArgs.serverNameOrHost);
        if (!server) {
          toolResult = { success: false, error: "No matching AWS server found in credentials." };
        } else {
          toolResult = await executeSSHCommand({
            host: server.host,
            username: server.username,
            privateKey: server.privateKey,
            password: server.password,
            port: server.port,
            command: fnArgs.command
          });
        }
      } else {
        toolResult = { error: `Unknown function call: ${fnName}` };
      }

      toolCallsPerformed.push({
        toolName: fnName,
        args: fnArgs,
        result: toolResult
      });

      // Append model function call to model turn
      contents.push(candidate.content);

      // Append tool execution response to message stream for next Gemini turn
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: fnName,
              response: { name: fnName, content: toolResult }
            }
          }
        ]
      });
    } else {
      // Final response text from Gemini
      return {
        response: part?.text || "Task completed successfully.",
        toolCallsPerformed
      };
    }
  }

  return {
    response: "Reached maximum agent interaction iterations.",
    toolCallsPerformed
  };
}

module.exports = {
  runGeminiAgent
};
