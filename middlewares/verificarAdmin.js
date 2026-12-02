/**
 * @file verificarAdmin.js
 * @description Middleware de autorización por rol. Verifica que el usuario autenticado
 *              (previamente validado por `verificarToken`) tenga rol de Administrador
 *              antes de permitir operaciones de creación, modificación o eliminación.
 */

/**
 * Comprueba si el rol corresponde a un administrador (insensible a mayúsculas).
 * @param {string} rol
 * @returns {boolean}
 */
const esRolAdmin = (rol) => {
    const normalizado = String(rol || '').trim().toLowerCase();
    return normalizado === 'administrador' || normalizado === 'admin';
};

/**
 * Middleware Express que restringe el acceso únicamente a usuarios Administradores.
 *
 * @param {import('express').Request} req - Objeto de petición (con `req.usuario`).
 * @param {import('express').Response} res - Objeto de respuesta.
 * @param {import('express').NextFunction} next - Siguiente middleware/controlador.
 */
const verificarAdmin = (req, res, next) => {
    if (!req.usuario) {
        return res.status(401).json({ error: 'Usuario no autenticado' });
    }

    if (!esRolAdmin(req.usuario.rol)) {
        return res.status(403).json({
            error: 'Acceso denegado: solo el Administrador puede realizar esta acción'
        });
    }

    next();
};

module.exports = verificarAdmin;
