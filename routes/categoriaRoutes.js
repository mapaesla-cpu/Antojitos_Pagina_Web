/**
 * @file categoriaRoutes.js
 * @description Rutas de categorías. Define los endpoints CRUD para la gestión
 *              de categorías de productos.
 *              Solo mapea rutas a funciones del controlador.
 */

const express = require('express');
const router = express.Router();
const categoriaController = require('../controllers/categoriaController');
const verificarToken = require('../middlewares/verificarToken');
const verificarAdmin = require('../middlewares/verificarAdmin');

// POST /api/auth/agregarCategoria → Agregar nueva categoría (solo Admin)
router.post('/agregarCategoria', verificarToken, verificarAdmin, categoriaController.agregar);

// GET /api/auth/consultarCategoria → Consultar todas las categorías (requiere auth)
router.get('/consultarCategoria', verificarToken, categoriaController.consultar);

// PUT /api/auth/actualizarCategoria/:id_categoria → Actualizar categoría por ID (solo Admin)
router.put('/actualizarCategoria/:id_categoria', verificarToken, verificarAdmin, categoriaController.actualizar);

// PUT /api/auth/categorias/desactivar/:id_categoria → Cambiar estado activo/inactivo (solo Admin)
router.put('/categorias/desactivar/:id_categoria', verificarToken, verificarAdmin, categoriaController.cambiarEstado);

module.exports = router;
