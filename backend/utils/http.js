const responder = (operacion, status = 200) => {
    return async (req, res) => {
        try {
            const datos = await operacion(req);

            return res.status(status).json({
                ok: true,
                datos
            });

        } catch (error) {
            const codigo = error.status || 500;

            if (codigo >= 500)
                console.error(error);

            return res.status(codigo).json({
                ok: false,
                mensaje: codigo >= 500
                    ? 'Ocurrió un error interno.'
                    : error.message
            });
        }
    };
};

module.exports = { responder };