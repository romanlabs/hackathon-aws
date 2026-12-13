# Política de seguridad

## Reportar una vulnerabilidad

No abras un issue público. Escribe un mensaje privado a los mantenedores del repositorio (Román o Sergio, equipo Coffee) a través de GitHub, con los pasos para reproducirla y el impacto. Responderemos lo antes posible.

## Qué no debe estar en el repositorio

Claves de API, credenciales de AWS, archivos `.env` ni valores de `VITE_API_KEY`. Si algo se filtró: desactiva la clave en API Gateway (o rota la credencial en IAM), crea una nueva y avisa al equipo.

## Alcance

Es un proyecto de hackathon con datos simulados. La clave del portal de la demo es visible en el navegador por diseño y está limitada por un plan de uso. Más detalle en [docs/seguridad.md](docs/seguridad.md).
