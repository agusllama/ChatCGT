# Chat CGT 🥁

Parodia humorística full stack de **ChatGPT** atendida por delegados sindicales en asamblea permanente. Pensada para presentar en clase, compartir por link y usar desde el celular al instante (sin registro ni base de datos).

## Stack y arquitectura

- **Frontend:** React + TypeScript + Vite + Tailwind CSS (`client/`). Modo oscuro estilo ChatGPT, 100% responsive, historial guardado localmente en `localStorage`, streaming SSE en vivo, selector de modos gremiales, *El Gordo del Bombo* animado (con sonido sintetizado al tocarlo), *Radar de Alerta de Flequillo* y botones truchos en la barra lateral.
- **Backend:** Node.js + Express + TypeScript (`server/`). Un único servicio HTTP que sirve la API (`/api/*`) y los archivos estáticos compilados (`dist/client`).
- **System prompt desacoplado:** Vive en [`prompts/system-prompt.md`](prompts/system-prompt.md). Nunca se envía al cliente ni queda expuesto en el bundle.
- **Proveedor de IA intercambiable:** Adaptador único en [`server/services/aiProvider.ts`](server/services/aiProvider.ts) con soporte para cualquier API **OpenAI-compatible** (Groq, OpenRouter, Cerebras, Mistral) y **Google Gemini** nativo, todo configurable por variables de entorno.
- **Protección anti-abuso sin BD:** Cookie de sesión firmada (`HMAC-SHA256`) + rate limit deslizante por sesión, por IP (tolerante a Wi-Fi compartido del aula) y tope global diario, límite de streams concurrentes, recorte automático de historial y cancelación inmediata al cortar el cliente.

---

## Cómo conseguir una API Key gratuita ($0)

### Opción recomendada: Google Gemini (Google AI Studio + fallback automático)
1. Creá una key gratis en [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey) (sin tarjeta de crédito).
2. Configurá en tu `.env`:
   ```env
   AI_PROVIDER=gemini
   AI_MODEL=gemini-3.8-flash
   AI_FALLBACK_MODEL=gemini-3.5-flash-lite
   AI_API_KEY=AIza_tu_key_aqui
   ```
   > Si el modelo titular devuelve `429` o falla al iniciar el stream, el backend reintenta automáticamente con `AI_FALLBACK_MODEL`.

### Alternativa #2: Groq (OpenAI-compatible)
1. Entrá a [https://console.groq.com/keys](https://console.groq.com/keys).
2. Creá una API Key (`gsk_...`).
3. Usá en tu `.env`:
   ```env
   AI_PROVIDER=openai-compatible
   AI_BASE_URL=https://api.groq.com/openai/v1
   AI_MODEL=llama-3.3-70b-versatile
   AI_API_KEY=gsk_tu_key_aqui
   ```

### Modo demo sin API Key (solo pruebas locales)
Si querés probar la interfaz y el streaming antes de sacar una key, usá `AI_PROVIDER=mock`.

---

## Correrlo en local

Requisitos: **Node.js 20+** (probado en Node 22 y 24).

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar variables de entorno
cp .env.example .env
# Editá .env y pegá tu AI_API_KEY (o usá AI_PROVIDER=mock para probar)

# 3. Levantar frontend (5173) + backend (3000) con recarga automática
npm run dev
```

Abrí `http://localhost:5173` en tu navegador (o desde tu celular en la misma red local usando `--host` en Vite o corriendo el build productivo).

### Tests y verificación
```bash
npm run typecheck   # Chequeo estricto de TypeScript (cliente + servidor)
npm test            # Suite de tests unitarios e integración (Vitest + Supertest)
npm run build       # Compila client -> dist/client y server -> dist/server
npm start           # Corre el servidor productivo en http://localhost:3000
```

### Editar chistes y reglas del personaje
Editá directamente [`prompts/system-prompt.md`](prompts/system-prompt.md). En desarrollo (y en producción cada 3 segundos si montás el archivo como volumen) los cambios se aplican sin reiniciar ni tocar código.

---

## Despliegue en Oracle Cloud VPS (ARM64) con Docker y Portainer

El `Dockerfile` multi-stage usa `node:22-bookworm-slim`, compatible de forma nativa con **ARM64** (Ampere A1 de Oracle Cloud) y **AMD64**, sin dependencias nativas problemáticas y en un **único contenedor**.

### Opción A: Portainer desde repositorio Git (recomendada)
1. Subí este proyecto a un repositorio Git (GitHub/GitLab).
2. En **Portainer** -> **Stacks** -> **Add stack**:
   - Elegí **Repository**.
   - Pegá la URL de tu repo y dejá `Compose path` en `docker-compose.yml`.
3. En la sección **Environment variables** de Portainer cargá al menos:
   - `AI_API_KEY`: tu key de Groq (o Gemini).
   - `SESSION_SECRET`: una cadena larga aleatoria (ej: generada con `openssl rand -hex 32`).
   - `TRUST_PROXY`: `true` (si estás detrás de Nginx Proxy Manager, Traefik o Caddy).
   - `TRUST_CLOUDFLARE`: `true` *(solo si usás Cloudflare Proxy / Tunnel adelante de la VPS)*.
   - *(Opcional)* `HOST_PORT`: puerto público en la VPS (por defecto `3000`).
4. Hacé clic en **Deploy the stack**. Portainer construye la imagen nativamente en ARM64 y levanta el contenedor con healthcheck incluido.

### Opción B: Build manual en la VPS (sin Git en Portainer)
```bash
# En tu VPS Oracle ARM64 dentro de la carpeta del proyecto:
cp .env.example .env
nano .env   # cargá AI_API_KEY y SESSION_SECRET

docker compose up -d --build
```

> **Nota para Oracle Cloud:** acordate de habilitar el puerto elegido (`3000` o `80/443` si usás Nginx Proxy Manager / Cloudflare Tunnel) en la **Security List / VCN** de Oracle Cloud y en `iptables`/`ufw` si corresponde.

---

## Endpoints principales

- `GET /api/health`: estado del servicio y verificación de configuración (no expone secretos).
- `GET /api/session`: emite cookie de sesión firmada y devuelve límites públicos/modos.
- `POST /api/chat`: valida entrada, aplica rate limits y devuelve la respuesta en streaming SSE.
