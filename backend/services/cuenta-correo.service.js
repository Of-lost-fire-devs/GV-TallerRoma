const nodemailer = require('nodemailer');
let transport;

const config = () => {
    if (process.env.RESEND_API_KEY?.trim() && process.env.ROMA_CORREO_FROM?.trim())
        return { api: process.env.RESEND_API_KEY.trim(), from: process.env.ROMA_CORREO_FROM.trim() };
    const { ROMA_SMTP_HOST: host, ROMA_SMTP_PORT: rawPort, ROMA_SMTP_FROM: from,
        ROMA_SMTP_USER: user, ROMA_SMTP_PASS: pass } = process.env;
    const port = Number(rawPort || 587);
    if (!host || !from || !user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { from, opciones: { host, port, secure: port === 465, requireTLS: port !== 465,
        auth: { user, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000 } };
};

exports.disponible = () => !!config();
exports.enviar = async (to, tipo, codigo) => {
    const { from, opciones, api } = config() || {};
    if (!from) throw new Error('Correo saliente no configurado');
    const subject = tipo === 'clave' ? 'Taller Roma: código para recuperar tu contraseña'
        : 'Taller Roma: confirmá tu correo';
    const text = `Tu código de Taller Roma es: ${codigo}\n\nVence en 10 minutos y se puede usar una sola vez.\nSi no lo solicitaste, ignorá este correo. No compartas el código.`;
    if (api) {
        const respuesta = await fetch('https://api.resend.com/emails', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
            headers: { Authorization: `Bearer ${api}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from, to: [to], subject, text })
        });
        if (!respuesta.ok) throw new Error('El proveedor de correo rechazó el envío');
        return;
    }
    transport ||= nodemailer.createTransport(opciones);
    const info = await transport.sendMail({ from, to: [{ address: to }], subject, text });
    if (!info.accepted.length) throw new Error('SMTP no aceptó el destinatario');
};
