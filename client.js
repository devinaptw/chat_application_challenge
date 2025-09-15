const io = require("socket.io-client");
const readline = require("readline");
const crypto = require("crypto");

const socket = io("http://localhost:3000");

const rl = readline.createInterface({
	input: process.stdin,
	output: process.stdout,
	prompt: "> ",
});

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
	modulusLength: 2048,
	publicKeyEncoding: { type: "spki", format: "pem" },
	privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

let targetUsername = "";
let username = "";
const users = new Map();

function encryptMessage(pubKeyPem, plaintext) {
	return crypto
		.publicEncrypt(pubKeyPem, Buffer.from(plaintext))
		.toString("base64");
}

function decryptMessage(cipher) {
	try {
		return crypto
			.privateDecrypt(privateKey, Buffer.from(cipher, "base64"))
			.toString();
	} catch {
		return null;
	}
}

socket.on("connect", () => {
	console.log("Connected to the server");

	rl.question("Enter your username: ", (input) => {
		username = input;
		console.log(`Welcome, ${username} to the chat`);

		socket.emit("registerPublicKey", { username, publicKey });
		rl.prompt();

		rl.on("line", (message) => {
			if (message.trim()) {
				if ((match = message.match(/^!secret (\w+)$/))) {
					targetUsername = match[1];
					console.log(`Now secretly chatting with ${targetUsername}`);
				} else if (message.match(/^!exit$/)) {
					console.log(`No more secretly chatting with ${targetUsername}`);
					targetUsername = "";
				} else {
					if (targetUsername && users.has(targetUsername)) {
						const cipher = encryptMessage(users.get(targetUsername), message);
						socket.emit("message", {
							username,
							message: JSON.stringify({
								encrypted: true,
								target: targetUsername,
								cipher,
							}),
						});
					} else {
						socket.emit("message", { username, message });
					}
				}
			}
			rl.prompt();
		});
	});
});

socket.on("init", (keys) => {
	keys.forEach(([user, key]) => users.set(user, key));
	console.log(`\nThere are currently ${users.size} users in the chat`);
	rl.prompt();
});

socket.on("newUser", (data) => {
	const { username, publicKey } = data;
	users.set(username, publicKey);
	console.log(`${username} joined the chat`);
	rl.prompt();
});

socket.on("message", (data) => {
	const { username: senderUsername, message: senderMessage } = data;

	if (senderUsername === username) return rl.prompt();

	try {
		const parsed = JSON.parse(senderMessage);
		if (parsed.encrypted && parsed.target) {
			if (parsed.target === username) {
				const decrypted = decryptMessage(parsed.cipher);
				if (decrypted) {
					console.log(`${senderUsername} (secret): ${decrypted}`);
				} else {
					console.log(`${senderUsername}: (failed to decrypt)`);
				}
			} else {
				console.log(
					`${senderUsername} (secret to ${parsed.target}): ${parsed.cipher}`
				);
			}
		} else {
			console.log(`${senderUsername}: ${senderMessage}`);
		}
	} catch {
		console.log(`${senderUsername}: ${senderMessage}`);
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
