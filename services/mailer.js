const nodemailer = require("nodemailer");

async function sendPasswordReset(to, name, link, minutes) {
  const transporter = nodemailer.createTransport({
    service: "Gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });

  await transporter.sendMail({
    from: `"NoteIT Support" <${process.env.EMAIL_USER}>`,
    to,
    subject: "Reset your NoteIT password",
    text: `Hello ${name},\n\nOpen this link to choose a new password:\n${link}\n\nThe link works once and expires in ${minutes} minutes. If you did not ask for it, ignore this email; your password has not changed.\n\nRegards,\nNoteIT`,
  });
}

module.exports = { sendPasswordReset };
