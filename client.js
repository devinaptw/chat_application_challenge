const io = require("socket.io-client");
const readline = require("readline");
const crypto = require("crypto");

const socket = io("http://localhost:3000");

const rl = readline.createInterface({
	input: process.stdin,
	output: process.stdout,
	prompt: "> ",
});

let username = "";

function computeHash(text) {
	return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

const DELIM = ":::";

socket.on("connect", () => {
	console.log("Connected to the server");

	rl.question("Enter your username: ", (input) => {
		username = input.trim() || "anonymous";
		console.log(`Welcome, ${username} to the chat`);
		rl.prompt();

		rl.on("line", (message) => {
			if (!message.trim()) {
				rl.prompt();
				return;
			}

			const hash = computeHash(message);
			const embedded = `${hash}${DELIM}${message}`;

			socket.emit("message", { username, message: embedded });
			rl.prompt();
		});
	});
});

socket.on("message", (data) => {
	const { username: senderUsername, message: senderMessage } = data;

	if (senderUsername === username) {
		return rl.prompt();
	}

	if (typeof senderMessage === "string" && senderMessage.includes(DELIM)) {
		const idx = senderMessage.indexOf(DELIM);
		const receivedHash = senderMessage.substring(0, idx);
		const receivedText = senderMessage.substring(idx + DELIM.length);

		const recomputed = computeHash(receivedText);

		console.log(`${senderUsername}: ${receivedText}`);

		if (recomputed !== receivedHash) {
			console.warn("the message may have been changed during transmission");
		}
	} else {
		console.log(`${senderUsername}: ${senderMessage}`);
		console.warn("the message may have been changed during transmission");
	}

	rl.prompt();
});

socket.on("disconnect", () => {
	console.log("Server disconnected, Exiting...");
	rl.close();
	process.exit(0);
});

rl.on("SIGINT", () => {
	console.log("\nExiting...");
	socket.disconnect();
	rl.close();
	process.exit(0);
});
