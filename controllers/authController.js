/**
 * @file authController.js
 * @description Controlador de autenticación. Maneja login, registro de usuarios
 *              y recuperación de contraseña. Recibe las peticiones HTTP, invoca
 *              el modelo correspondiente y devuelve la respuesta JSON.
 */

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const usuarioModel = require('../models/usuarioModel');

/** Clave secreta para firmar los tokens JWT desde .env */
const JWT_SECRET = process.env.JWT_SECRET;

/** Almacén temporal en memoria de códigos de recuperación: correo -> { codigo, idUsuario, expira } */
const codigosRecuperacion = new Map();

/** Transportador de correo para enviar códigos de recuperación */
const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

/**
 * Inicia sesión de un usuario y genera un token JWT válido por 8 horas.
 *
 * @param {import('express').Request} req - Objeto de petición.
 * @param {string} req.body.correo - Correo del usuario.
 * @param {string} req.body.contrasena - Contraseña en texto plano.
 * @param {import('express').Response} res - Objeto de respuesta.
 * @returns {void} Responde con JSON: { mensaje, token, rol } o error.
 */
const login = async (req, res) => {
    const { correo, contrasena } = req.body;

    try {
        const results = await usuarioModel.buscarPorCorreo(correo);

        if (results.length === 0) {
            return res.status(401).json({ mensaje: 'Usuario no encontrado' });
        }

        const usuario = results[0];
        const passwordValida = await bcrypt.compare(contrasena, usuario.contrasena);

        if (!passwordValida) {
            return res.status(401).json({ mensaje: 'Contraseña incorrecta' });
        }

        // Genera el token con el ID y rol del usuario
        const token = jwt.sign(
            { id: usuario.id_usuario, rol: usuario.rol },
            JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({ mensaje: 'Login exitoso', token, rol: usuario.rol });

    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({ mensaje: 'Error en el servidor' });
    }
};

/**
 * Registra un nuevo usuario en el sistema encriptando su contraseña.
 *
 * @param {import('express').Request} req - Objeto de petición.
 * @param {string} req.body.nombre - Nombre del nuevo usuario.
 * @param {string} req.body.correo - Correo del nuevo usuario.
 * @param {string} req.body.contrasena - Contraseña en texto plano.
 * @param {string} req.body.rol - Rol del usuario ('admin' | 'cliente').
 * @param {import('express').Response} res - Objeto de respuesta.
 * @returns {void} Responde con JSON: { mensaje } o error.
 */
const registrarse = async (req, res) => {
    const { nombre, correo, contrasena, rol } = req.body;

    try {
        // Encripta la contraseña con bcrypt (salt de 10 rondas)
        const hash = await bcrypt.hash(contrasena, 10);
        await usuarioModel.crearUsuario(nombre, correo, hash, rol);
        res.status(201).json({ mensaje: 'Usuario creado exitosamente!' });

    } catch (error) {
        // Correo duplicado — restricción UNIQUE en la BD
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ mensaje: 'El correo ya está registrado' });
        }
        console.error('Error al registrar usuario:', error);
        res.status(500).json({ mensaje: 'Error al guardar el usuario en la base de datos' });
    }
};

/**
 * Recuperación de contraseña (Paso 1): genera un código de 6 dígitos con validez de 15 minutos
 * y lo envía al correo electrónico del usuario registrado.
 *
 * @param {import('express').Request} req - Objeto de petición.
 * @param {string} req.body.correo - Correo del usuario que olvidó su contraseña.
 * @param {import('express').Response} res - Objeto de respuesta.
 * @returns {void} Responde con JSON: { mensaje } o error.
 */
const recuperarContrasena = async (req, res) => {
    const correo = String(req.body.correo || '').trim().toLowerCase();

    if (!correo) {
        return res.status(400).json({ mensaje: 'Por favor ingresa tu correo electrónico.' });
    }

    try {
        const results = await usuarioModel.buscarPorCorreo(correo);

        if (results.length === 0) {
            return res.status(404).json({ mensaje: 'Usuario no encontrado' });
        }

        const usuario = results[0];
        const codigo = Math.floor(100000 + Math.random() * 900000).toString();
        const expira = Date.now() + 15 * 60 * 1000; // 15 minutos

        codigosRecuperacion.set(correo, {
            codigo,
            idUsuario: usuario.id_usuario,
            expira
        });

        if (process.env.NODE_ENV !== 'test') {
            await transporter.sendMail({
                from: process.env.EMAIL_USER,
                to: correo,
                subject: 'Código de recuperación de contraseña - AntoJitos',
                text: `Hola ${usuario.nombre || ''},\n\nTu código de verificación para restablecer tu contraseña es: ${codigo}\n\nEste código es válido por 15 minutos.\nSi no solicitaste este cambio, ignora este mensaje.`
            });
        }

        res.json({ mensaje: 'Se ha enviado un código de verificación a tu correo electrónico.' });

    } catch (error) {
        console.error('Error en recuperarContrasena:', error);
        res.status(500).json({ mensaje: 'Error al enviar el código de recuperación' });
    }
};

/**
 * Restablecimiento de contraseña (Paso 2): valida el código enviado al correo
 * y actualiza la contraseña del usuario en la base de datos.
 *
 * @param {import('express').Request} req - Objeto de petición.
 * @param {string} req.body.correo - Correo del usuario.
 * @param {string} req.body.codigo - Código de 6 dígitos recibido por correo.
 * @param {string} req.body.nuevaContrasena - Nueva contraseña (mínimo 6 caracteres).
 * @param {import('express').Response} res - Objeto de respuesta.
 */
const restablecerContrasena = async (req, res) => {
    const correo = String(req.body.correo || '').trim().toLowerCase();
    const codigo = String(req.body.codigo || '').trim();
    const nuevaContrasena = String(req.body.nuevaContrasena || '');

    if (!correo || !codigo || !nuevaContrasena) {
        return res.status(400).json({ mensaje: 'Completa todos los campos requeridos.' });
    }

    if (nuevaContrasena.trim().length < 6) {
        return res.status(400).json({ mensaje: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }

    const registro = codigosRecuperacion.get(correo);
    if (!registro || registro.codigo !== codigo || Date.now() > registro.expira) {
        if (registro && Date.now() > registro.expira) {
            codigosRecuperacion.delete(correo);
        }
        return res.status(400).json({ mensaje: 'Código inválido o expirado.' });
    }

    try {
        const nuevoHash = await bcrypt.hash(nuevaContrasena, 10);
        await usuarioModel.actualizarContrasena(registro.idUsuario, nuevoHash);
        codigosRecuperacion.delete(correo);

        res.json({ mensaje: 'Contraseña restablecida exitosamente. Ya puedes iniciar sesión.' });
    } catch (error) {
        console.error('Error en restablecerContrasena:', error);
        res.status(500).json({ mensaje: 'Error al restablecer la contraseña' });
    }
};


module.exports = {
    login,
    registrarse,
    recuperarContrasena,
    restablecerContrasena,
    codigosRecuperacion
};
