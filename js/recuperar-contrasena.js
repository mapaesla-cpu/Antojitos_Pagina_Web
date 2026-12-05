/**
 * @file recuperar-contrasena.js
 * @description Módulo frontend para la recuperación y restablecimiento de contraseña
 *              en dos pasos: envío de código al correo y validación + cambio de contraseña.
 */

const btnEnviarCodigo = document.getElementById('enviar-codigo-btn');
const btnRestablecer = document.getElementById('restablecer-btn');
const btnVolver = document.getElementById('volver-btn');

const pasoCorreo = document.getElementById('paso-correo');
const pasoRestablecer = document.getElementById('paso-restablecer');

if (btnEnviarCodigo) {
    btnEnviarCodigo.addEventListener('click', async () => {
        const correo = document.getElementById('correo').value.trim();

        if (!correo) {
            alert('Por favor ingresa tu correo electrónico.');
            return;
        }

        btnEnviarCodigo.disabled = true;
        btnEnviarCodigo.textContent = 'Enviando...';

        try {
            const res = await fetch('http://localhost:3000/api/auth/login/recuperar-contrasena', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ correo })
            });

            const data = await res.json();

            if (res.ok) {
                alert(data.mensaje || 'Código enviado a tu correo.');
                if (pasoRestablecer) {
                    pasoRestablecer.style.display = 'block';
                }
                document.getElementById('correo').readOnly = true;
                btnEnviarCodigo.textContent = 'Reenviar código';
            } else {
                alert(data.mensaje || data.error || 'No se pudo enviar el código.');
                btnEnviarCodigo.textContent = 'Enviar código';
            }
        } catch (error) {
            console.error('Error al solicitar código de recuperación:', error);
            alert('Error de conexión con el servidor.');
            btnEnviarCodigo.textContent = 'Enviar código';
        } finally {
            btnEnviarCodigo.disabled = false;
        }
    });
}

if (btnRestablecer) {
    btnRestablecer.addEventListener('click', async () => {
        const correo = document.getElementById('correo').value.trim();
        const codigo = document.getElementById('codigo').value.trim();
        const nuevaContrasena = document.getElementById('nueva-contrasena').value;
        const confirmarContrasena = document.getElementById('confirmar-contrasena').value;

        if (!codigo || codigo.length !== 6) {
            alert('Ingresa el código de 6 dígitos enviado a tu correo.');
            return;
        }

        if (!nuevaContrasena || nuevaContrasena.trim().length < 6) {
            alert('La nueva contraseña debe tener al menos 6 caracteres.');
            return;
        }

        if (nuevaContrasena !== confirmarContrasena) {
            alert('Las contraseñas no coinciden.');
            return;
        }

        btnRestablecer.disabled = true;

        try {
            const res = await fetch('http://localhost:3000/api/auth/login/restablecer-contrasena', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ correo, codigo, nuevaContrasena })
            });

            const data = await res.json();

            if (res.ok) {
                alert(data.mensaje || 'Contraseña restablecida exitosamente.');
                window.location.href = 'login.html';
            } else {
                alert(data.mensaje || data.error || 'No se pudo restablecer la contraseña.');
            }
        } catch (error) {
            console.error('Error al restablecer contraseña:', error);
            alert('Error de conexión con el servidor.');
        } finally {
            btnRestablecer.disabled = false;
        }
    });
}

if (btnVolver) {
    btnVolver.addEventListener('click', (e) => {
        e.preventDefault();
        window.location.href = 'login.html';
    });
}
