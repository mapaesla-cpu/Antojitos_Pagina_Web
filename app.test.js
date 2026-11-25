/**
 * @file app.test.js
 * @description Pruebas automatizadas para el inicio de sesión (login) y la gestión
 *              de insumos, verificando que respondan correctamente con y sin token
 *              de autenticación JWT.
 *              Compatible con Jest (`npm test`) y con el runner nativo (`node --test`).
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || 'clave_secreta_pruebas_jwt';

const assert = require('assert');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

// Compatibilidad dual: funciona con Jest y con node --test
const nodeTest = typeof describe === 'undefined' ? require('node:test') : null;
const describeFn = typeof describe !== 'undefined' ? describe : nodeTest.describe;
const testFn = typeof test !== 'undefined' ? test : nodeTest.test;
const beforeAllFn = typeof beforeAll !== 'undefined' ? beforeAll : nodeTest.before;
const afterAllFn = typeof afterAll !== 'undefined' ? afterAll : nodeTest.after;

// Evitar que db.js intente abrir una conexión real a MySQL durante las pruebas
const db = require('./db');
db.query = () => {};

const verificarToken = require('./middlewares/verificarToken');
const authController = require('./controllers/authController');
const insumoController = require('./controllers/insumoController');
const usuarioModel = require('./models/usuarioModel');
const insumoModel = require('./models/insumoModel');

/**
 * Simula una petición HTTP a través de una cadena de middlewares/controladores de Express
 * (por ejemplo: [verificarToken, insumoController.agregar]) y captura el status y JSON devueltos.
 *
 * @param {Array<Function>} handlers - Middlewares y controlador de la ruta.
 * @param {Object} opciones - Datos de la petición ({ headers, body, params }).
 * @returns {Promise<{ status: number, body: Object }>}
 */
const ejecutarEndpoint = async (handlers, { headers = {}, body = {}, params = {} } = {}) => {
    const req = { headers, body, params };
    let statusCode = 200;
    let responseBody = null;
    let finalizado = false;

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(data) {
            responseBody = data;
            finalizado = true;
            return this;
        }
    };

    for (const handler of handlers) {
        if (finalizado) break;
        let nextLlamado = false;
        const next = () => {
            nextLlamado = true;
        };
        await handler(req, res, next);
        if (!nextLlamado && !finalizado) break;
    }

    return { status: statusCode, body: responseBody };
};

describeFn('Pruebas de Inicio de Sesión y Gestión de Insumos', () => {
    let tokenValido;

    // Guardar referencias originales de los modelos
    const origBuscarPorCorreo = usuarioModel.buscarPorCorreo;
    const origConsultarTodos = insumoModel.consultarTodos;
    const origAgregar = insumoModel.agregar;
    const origActualizar = insumoModel.actualizar;
    const origEliminar = insumoModel.eliminar;
    const origObtenerAlertas = insumoModel.obtenerAlertas;

    beforeAllFn(() => {
        tokenValido = jwt.sign(
            { id: 1, rol: 'admin' },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );
    });

    afterAllFn(() => {
        usuarioModel.buscarPorCorreo = origBuscarPorCorreo;
        insumoModel.consultarTodos = origConsultarTodos;
        insumoModel.agregar = origAgregar;
        insumoModel.actualizar = origActualizar;
        insumoModel.eliminar = origEliminar;
        insumoModel.obtenerAlertas = origObtenerAlertas;

        if (typeof db.end === 'function') {
            db.end(() => {});
        }
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  1. PRUEBAS DE INICIO DE SESIÓN (LOGIN)
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('POST /api/auth/login — Inicio de sesión', () => {
        testFn('Debe iniciar sesión correctamente y retornar un token JWT con credenciales válidas', async () => {
            const hashPassword = await bcrypt.hash('admin123', 10);
            usuarioModel.buscarPorCorreo = async () => [
                {
                    id_usuario: 1,
                    nombre: 'Admin Antojitos',
                    correo: 'admin@antojitos.com',
                    contrasena: hashPassword,
                    rol: 'admin'
                }
            ];

            const res = await ejecutarEndpoint([authController.login], {
                body: { correo: 'admin@antojitos.com', contrasena: 'admin123' }
            });

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.mensaje, 'Login exitoso');
            assert.ok(res.body.token, 'Debe retornar un token JWT');
            assert.strictEqual(res.body.rol, 'admin');
        });

        testFn('Debe responder 401 si el correo del usuario no está registrado', async () => {
            usuarioModel.buscarPorCorreo = async () => [];

            const res = await ejecutarEndpoint([authController.login], {
                body: { correo: 'noexiste@antojitos.com', contrasena: '123' }
            });

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.mensaje, 'Usuario no encontrado');
        });

        testFn('Debe responder 401 si la contraseña ingresada es incorrecta', async () => {
            const hashPassword = await bcrypt.hash('correcta123', 10);
            usuarioModel.buscarPorCorreo = async () => [
                {
                    id_usuario: 1,
                    nombre: 'Admin Antojitos',
                    correo: 'admin@antojitos.com',
                    contrasena: hashPassword,
                    rol: 'admin'
                }
            ];

            const res = await ejecutarEndpoint([authController.login], {
                body: { correo: 'admin@antojitos.com', contrasena: 'incorrecta' }
            });

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.mensaje, 'Contraseña incorrecta');
        });
    });

    /* ══════════════════════════════════════════════════════════════════════
     *  2. PRUEBAS DE GESTIÓN DE INSUMOS (CON Y SIN TOKEN DE AUTENTICACIÓN)
     * ══════════════════════════════════════════════════════════════════════ */
    describeFn('Gestión de Insumos — Verificación con y sin Token JWT', () => {
        testFn('GET /api/auth/consultar — Debe rechazar con 401 si NO se envía token', async () => {
            const res = await ejecutarEndpoint([verificarToken, insumoController.consultar]);

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.error, 'Token no proporcionado');
        });

        testFn('GET /api/auth/consultar — Debe rechazar con 401 si el token es inválido', async () => {
            const res = await ejecutarEndpoint([verificarToken, insumoController.consultar], {
                headers: { authorization: 'Bearer token_invalido_123' }
            });

            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.error, 'Token inválido');
        });

        testFn('GET /api/auth/consultar — Debe retornar la lista de insumos con token válido', async () => {
            insumoModel.consultarTodos = async () => [
                { id_insumo: 1, nombre: 'Queso Mozzarella', unidad_medida: 'kg', cantidad_disponible: 15, stock_minimo: 5 }
            ];

            const res = await ejecutarEndpoint([verificarToken, insumoController.consultar], {
                headers: { authorization: `Bearer ${tokenValido}` }
            });

            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
            assert.strictEqual(res.body[0].nombre, 'Queso Mozzarella');
        });

        testFn('POST /api/auth/agregar — Debe rechazar con 401 sin token y agregar insumo con token válido', async () => {
            const nuevoInsumo = { nombre: 'Harina de Trigo', unidad: 'kg', cantidad: 20, stock: 5 };

            // 1. Petición sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.agregar], {
                body: nuevoInsumo
            });
            assert.strictEqual(resSinToken.status, 401);
            assert.strictEqual(resSinToken.body.error, 'Token no proporcionado');

            // 2. Petición con token válido
            insumoModel.agregar = async () => ({ insertId: 10 });
            const resConToken = await ejecutarEndpoint([verificarToken, insumoController.agregar], {
                headers: { authorization: `Bearer ${tokenValido}` },
                body: nuevoInsumo
            });
            assert.strictEqual(resConToken.status, 200);
            assert.strictEqual(resConToken.body.mensaje, 'Insumo agregado correctamente');
        });

        testFn('PUT /api/auth/actualizar/:id_insumo — Debe rechazar con 401 sin token y actualizar con token válido', async () => {
            const datosActualizados = {
                nombre: 'Harina Especial',
                unidad_medida: 'kg',
                cantidad_disponible: 30,
                stock_minimo: 5
            };

            // 1. Petición sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.actualizar], {
                params: { id_insumo: '1' },
                body: datosActualizados
            });
            assert.strictEqual(resSinToken.status, 401);
            assert.strictEqual(resSinToken.body.error, 'Token no proporcionado');

            // 2. Petición con token válido
            insumoModel.actualizar = async () => ({ affectedRows: 1 });
            const resConToken = await ejecutarEndpoint([verificarToken, insumoController.actualizar], {
                headers: { authorization: `Bearer ${tokenValido}` },
                params: { id_insumo: '1' },
                body: datosActualizados
            });
            assert.strictEqual(resConToken.status, 200);
            assert.strictEqual(resConToken.body.mensaje, 'Insumo actualizado correctamente');
        });

        testFn('DELETE /api/auth/eliminar/:id_insumo — Debe rechazar con 401 sin token y eliminar con token válido', async () => {
            // 1. Petición sin token
            const resSinToken = await ejecutarEndpoint([verificarToken, insumoController.eliminar], {
                params: { id_insumo: '1' }
            });
            assert.strictEqual(resSinToken.status, 401);
            assert.strictEqual(resSinToken.body.error, 'Token no proporcionado');

            // 2. Petición con token válido
            insumoModel.eliminar = async () => ({ affectedRows: 1 });
            const resConToken = await ejecutarEndpoint([verificarToken, insumoController.eliminar], {
                headers: { authorization: `Bearer ${tokenValido}` },
                params: { id_insumo: '1' }
            });
            assert.strictEqual(resConToken.status, 200);
            assert.strictEqual(resConToken.body.mensaje, 'Insumo eliminado correctamente');
        });
    });
});
