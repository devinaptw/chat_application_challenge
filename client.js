const io = require("socket.io-client");
const readline = require("readline");
const crypto = require("crypto");

const socket = io("http://localhost:3000");

const rl = readline.createInterface({
	input: process.stdin,
	output: process.stdout,
	prompt: "> ",
});

let registeredUsername = "";
let username = "";
const users = new Map();

// Generate RSA keypair for this client
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
	modulusLength: 2048,
	publicKeyEncoding: { type: "spki", format: "pem" },
	privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

// Sign a message
function signMessage(text) {
	const signer = crypto.createSign("SHA256");
	signer.update(text);
	signer.end();
	return signer.sign(privateKey, "base64");
}

// Verify a message
function verifyMessage(text, signature, pubKeyPem) {
	try {
		const verifier = crypto.createVerify("SHA256");
		verifier.update(text);
		verifier.end();
		return verifier.verify(pubKeyPem, signature, "base64");
	} catch (err) {
		return false;
	}
}

socket.on("connect", () => {
	console.log("Connected to the server");

	rl.question("Enter your username: ", (input) => {
		username = input.trim();
		registeredUsername = username;
		console.log(`Welcome, ${username} to the chat`);

		// Send public key to server
		socket.emit("registerPublicKey", {
			username,
			publicKey,
		});

		rl.prompt();

		rl.on("line", (message) => {
			if (!message.trim()) {
				rl.prompt();
				return;
			}

			if ((match = message.match(/^!impersonate (\w+)$/))) {
				username = match[1];
				console.log(`Now impersonating as ${username}`);
			} else if (message.match(/^!exit$/)) {
				username = registeredUsername;
				console.log(`Now you are ${username}`);
			} else {
				const signature = signMessage(message);
				socket.emit("message", { username, message, signature });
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
	const { username: senderUsername, message: senderMessage, signature } = data;

	// Ignore our own messages echoed back
	if (senderUsername === registeredUsername) {
		return rl.prompt();
	}

	const senderPublicKey = users.get(senderUsername);

	if (!senderPublicKey) {
		console.log(
			`${senderUsername}: ${senderMessage} (no public key, possible fake)`
		);
	} else {
		const verified = verifyMessage(senderMessage, signature, senderPublicKey);
		if (verified) {
			console.log(`${senderUsername}: ${senderMessage}`);
		} else {
			console.log(
				`${senderUsername}: ${senderMessage} WARNING: this user is fake!`
			);
		}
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
