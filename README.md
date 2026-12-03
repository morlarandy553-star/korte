# Korte

Plataforma web de gestión y reservas para barberos independientes, orientada inicialmente a profesionales en República Dominicana.

## Objetivo del producto

Centralizar la gestión de servicios, precios, horarios, clientes y citas desde un panel web adaptable a computadoras, tablets y teléfonos móviles. En fases posteriores incorporará reservas mediante WhatsApp Business API para que los clientes puedan consultar disponibilidad, agendar, cancelar o reprogramar citas sin crear cuenta ni instalar aplicaciones.

## Tecnologías utilizadas

- **Frontend:** React + JavaScript
- **Entorno de desarrollo y compilación:** Vite
- **Enrutamiento:** React Router DOM
- **Estilos:** CSS
- **Cliente BaaS preparado (sin tablas ni autenticación en esta fase):** `@supabase/supabase-js`

## Requisitos

- Node.js (versión LTS compatible con Vite; verificado en v24.20.0)
- npm (verificado en 11.19.0)

## Instalación y ejecución local

1. Instalar dependencias:

```bash
npm install
```

2. Configurar variables de entorno locales (opcional en Fase 1 para levantar la interfaz, requerido cuando se conecte Supabase):

```bash
cp .env.example .env
```

Completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en tu archivo `.env` local (este archivo está excluido de Git).

3. Iniciar el servidor de desarrollo:

```bash
npm run dev
```

4. Compilar para producción:

```bash
npm run build
```

5. Ejecutar análisis estático (linter):

```bash
npm run lint
```

## Variables de entorno

Las variables se documentan en `.env.example`:

- `VITE_SUPABASE_URL`: URL del proyecto en Supabase.
- `VITE_SUPABASE_ANON_KEY`: clave pública del proyecto (`anon` o `publishable key` de Supabase). Nunca debe utilizarse `service_role` en el frontend.

## Estructura inicial del proyecto

```text
korte/
├── public/
│   └── favicon.svg
├── src/
│   ├── constants/
│   │   └── routes.js
│   ├── layouts/
│   │   └── MainLayout.jsx
│   ├── lib/
│   │   └── supabase/
│   │       └── client.js
│   ├── pages/
│   │   └── Home.jsx
│   ├── styles/
│   │   └── global.css
│   ├── App.jsx
│   └── main.jsx
├── .env.example
├── .gitignore
├── .oxlintrc.json
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## Estado actual (Fase 1)

Completado en esta fase:

- Inicialización base con Vite + React + JavaScript.
- Instalación de dependencias aprobadas (`react`, `react-dom`, `react-router-dom`, `@supabase/supabase-js`).
- Configuración inicial de enrutamiento con `MainLayout` y vista de verificación `Home`.
- Estilos globales base con reset y variables CSS neutras provisionales.
- Preparación controlada del cliente Supabase en `src/lib/supabase/client.js` sin conexión a tablas ni credenciales embebidas.
- Configuración de `.env.example` y `.gitignore`.

## Funcionalidades pendientes (fases posteriores)

- Sistema de diseño e identidad visual definitiva.
- Esquema de base de datos en PostgreSQL, relaciones y políticas RLS en Supabase.
- Autenticación de barberos con Supabase Auth.
- Gestión de servicios, precios, horarios, clientes y citas.
- Motor de disponibilidad y reservas.
- Integración con WhatsApp Business API.
- Suscripciones, pagos y panel administrativo.
