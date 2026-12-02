/**
 * @file inventarioRoutes.js
 * @description Rutas de inventario. Define los endpoints para registrar entradas,
 *              salidas y el descuento automático de insumos al procesar pedidos.
 *              Solo mapea rutas a funciones del controlador.
 */

const express = require('express');
const router = express.Router();
const inventarioController = require('../controllers/inventarioController');
const verificarToken = require('../middlewares/verificarToken');
const verificarAdmin = require('../middlewares/verificarAdmin');

// POST /api/auth/insumos/entrada → Registrar entrada de insumos (solo Admin)
router.post('/insumos/entrada', verificarToken, verificarAdmin, inventarioController.registrarEntrada);

// POST /api/auth/insumos/salida → Registrar salida de insumos (solo Admin)
router.post('/insumos/salida', verificarToken, verificarAdmin, inventarioController.registrarSalida);

// POST /api/auth/inventario/descontar → Descontar insumos al confirmar pedido desde el menú
router.post('/inventario/descontar', inventarioController.descontarInventario);

module.exports = router;
