# 📝 NoteIT

[![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodejs&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/license/isc-license-txt)

NoteIT is a secure, modern, and thoughtfully designed note-taking platform built for users who want a fast, reliable, and private way to capture and organize ideas. This repository contains the web and backend experience behind the NoteIT ecosystem, combining a polished frontend with a robust Node.js and Express server powered by MongoDB Atlas.

Whether you are journaling, managing tasks, saving research, or collaborating on shared knowledge, NoteIT delivers a clean and dependable experience across devices.

- Live site: https://noteit.co.in
- Repository: https://github.com/ganeshsharma-dev/NoteIT

---

## 📖 About

NoteIT is designed to make personal knowledge management feel effortless. The platform combines a lightweight, responsive web experience with a secure backend to support note creation, organization, sharing, and long-term access from anywhere.

Built with modern web technologies and a focus on reliability, the application emphasizes secure authentication, protected data handling, and a smooth user experience for both everyday productivity and larger knowledge workflows.

---

## ✨ Features

- Secure user registration and login
- Password recovery through email-based flow
- Create, edit, and delete notes with ease
- Mark notes as favorites for quick access
- Share notes securely with other users
- View and manage shared notes in one place
- Update profile information and manage account settings
- Protect sensitive account actions with hashed credentials
- Enjoy a responsive and polished web experience

---

## 🌐 Live Demo

- Website: https://noteit.co.in
- Web app: https://noteit.co.in/notelist.html

---

## 🏗 Architecture

```mermaid
flowchart TD
    A[Responsive Web UI<br/>HTML / CSS / JavaScript] --> B[Authentication Layer]
    B --> C[Express REST API]
    C --> D[(MongoDB Atlas)]
```

The project follows a clean layered architecture designed for maintainability and scalability:

- Frontend: delivers the interactive web experience and user interfaces
- Routes: manage authentication, note operations, sharing, and user account actions
- Models: define the core data structures for users, notes, and shared records
- Database: persists application data securely in MongoDB Atlas

---

## 🛠 Tech Stack

### Frontend

- HTML5
- CSS3
- JavaScript

### Backend

- Node.js
- Express.js

### Database

- MongoDB Atlas
- Mongoose

### Authentication & Utilities

- bcryptjs
- dotenv
- nodemailer
- cors
- body-parser

---

## 📂 Project Structure

```text
public/
routes/
models/
utils/
middleware/
services/
server.js
package.json
README.md
```

---

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/ganeshsharma-dev/NoteIT.git
cd NoteIT
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill in the values.

### 4. Start the server

```bash
npm start
```

---

## 🔐 Environment Variables

| Name | Purpose |
| --- | --- |
| `MONGO_ATLAS` | MongoDB connection string |
| `PORT`, `HOST` | Listen port and address (default `5000` on `127.0.0.1`) |
| `APP_URL` | Public site address used in password reset links |
| `EMAIL_USER`, `EMAIL_PASS` | Gmail account and app password that send reset links |
| `NODE_ENV` | `production` makes the session cookie HTTPS only |
| `CORS_ORIGINS` | Extra web origins allowed to call the API |
| `DNS_SERVERS` | Optional DNS servers for resolving Atlas |
| `ENABLE_AGENT` | `true` turns on the AI assistant and credential vault (off by default) |
| `AGENT_ALLOWED_EMAILS` | Accounts allowed to use the assistant |
| `ENCRYPTION_SECRET` | Vault key, at least 32 characters, required with the agent |

Keep credentials private and never commit them.

---

## 📡 API Overview

Login sets an HttpOnly session cookie for the web pages and returns a `token`.
Native clients send it as `Authorization: Bearer <token>`. Every endpoint except
register, login, logout, forgot-password and reset-password needs it. A user id in
a URL must be the logged-in user's id; user ids in request bodies are ignored.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/register` | Register a new account |
| POST | `/login`, `/logout` | Start or end a session |
| POST | `/forgot-password` | Email a single-use reset link (valid 30 minutes) |
| POST | `/reset-password` | Set a new password with the emailed token |
| POST | `/change-password` | Change the password while logged in |
| POST | `/update-profile`, `/delete-account`, `/help-support` | Account actions |
| POST | `/api/notes` | Create a note |
| GET | `/api/notes/user/:userId` | List your notes |
| PUT / DELETE | `/api/notes/:userId/:noteId` | Update (owner or "edit" share) or delete (owner) |
| PATCH | `/api/notes/:userId/:noteId/favorite` | Toggle favorite |
| GET | `/api/notes/:userId/favorites` | List favorites |
| GET | `/api/notes/user/shared-notes/:userId` | Notes shared by or with you |
| POST | `/api/notes/share-note` | Share a note (`read` or `edit`) |
| DELETE | `/api/notes/revoke-share/:shareId/:ownerId` | Revoke a share |

---

## 🔒 Security

- Passwords hashed with bcrypt; only hashes of session and reset tokens are stored
- Ownership checked on every note, share and account request
- Rate limits on login, registration, password reset and sharing
- Request fields are type checked to block query operator injection
- User text is escaped before display

---

## 📌 Roadmap

### Completed

- Secure authentication flow
- Full note CRUD experience
- Favorite note support
- Note sharing and shared-note management
- Profile updates and account controls
- Password reset workflow

### Planned

- Dark mode for better readability
- Rich text editing for structured notes
- Image and media attachments
- Offline support for continued access
- Collaborative editing and multi-user workflows

---

## 🤝 Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes and keep them focused.
4. Test your changes locally.
5. Open a pull request with a clear description.

---

## 👨‍💻 Developer

Ganesh Sharma

Senior Android & Kotlin Multiplatform Developer with strong experience in full-stack development, product engineering, and modern application architecture.

- 🐙 **GitHub:** [ganeshsharma-dev](https://github.com/ganeshsharma-dev)
- 🔗 **LinkedIn:** [Ganesh Sharma](https://www.linkedin.com/in/ganeshsharma-dev/)
- 🌐 **Website:** [noteit.co.in](https://noteit.co.in)

---
# ⭐ Show your support

If you like this project, please consider giving it a ⭐ on GitHub.

---

## 📄 License

This project is licensed under the **GNU General Public License v3.0**. See the [LICENSE](LICENSE) file for details.

---

*Developed with ❤️ by [Ganesh Sharma](https://github.com/ganeshsharma-dev)