# Hot / Cold: publicarlo (sin nada corriendo en tu Mac)

- **Backend**: una Space de Hugging Face (Docker, CPU gratis). Corre Clipstral, arma el banco de fotos y llama a Mistral.
- **Web**: Vercel. Llama a la Space.
- **Banco de fotos**: Open Images (licencia CC BY 2.0, se puede publicar citando a cada autor). Unas 2.400 fotos de animales, comida, objetos, vehículos, plantas y lugares, sin personas y con un tope de 25 fotos por tipo de cosa. Se arma solo la primera vez que arranca la Space (alrededor de una hora) y queda guardado en un dataset privado de tu cuenta de Hugging Face, así los reinicios tardan minutos.

## Antes de empezar: Hugging Face pide plan pago

Desde mediados de 2026, crear una Space que corre código (Docker o Gradio) requiere un plan pago en Hugging Face; las Spaces estáticas siguen siendo gratis. La opción gratis de ZeroGPU solo existe para Gradio (no Docker) y en cuentas con más de 30 días.

- **Hoy:** la Space está en la cuenta personal de Huilen con **Hugging Face PRO (9 USD por mes)**, activo desde el 3 de diciembre de 2026 (se renueva el 1 de enero de 2027). PRO habilita CPU Basic con Docker, sin costo por hora.
- **Versión final:** pedirle a Mistral que la Space viva en la organización `mistralai`, que tiene su propio plan. Cuando se mude, se puede cancelar el PRO personal.

## Costos

| Qué | Cuánto | Quién paga |
| --- | --- | --- |
| Hugging Face PRO (hosting de la Space, CPU Basic) | 9 USD por mes, fijo | Cuenta de Huilen (hasta que pase a `mistralai`) |
| Clipstral | 0: corre adentro de la Space | — |
| Mistral Large 4 (Le Chonk) | 0,70 USD por millón de tokens de entrada, 2,10 USD por millón de salida. Estimado (sin medir): ~0,003 USD por comentario, ~0,03 USD por partida, ~30 USD cada 1.000 partidas | Dueño de la `MISTRAL_API_KEY` |
| Armar el banco (una sola vez) | ~3 a 4 USD de Mistral Large 4 | Dueño de la `MISTRAL_API_KEY` |
| Voxtral (transcribir la voz) | 0,0035 USD por minuto | Dueño de la `MISTRAL_API_KEY` |

- Lo único que crece con el uso es la API de Mistral. Para la review interna son centavos; si se publica y se viraliza, la key tiene que ser de Mistral.
- Ponerle un límite de gasto a la key en console.mistral.ai (facturación).
- Si hay mucha gente jugando a la vez, CPU Basic (2 núcleos) se puede poner lenta: Hugging Face tiene hardware más grande que se paga por hora.

## 1. Token de Hugging Face

1. Entrá a https://huggingface.co/settings/tokens → **Create new token** → tipo **Write** → nombre `hot-cold`.
2. Copialo (empieza con `hf_`). Lo usás en el paso 2 y en el 3.

## 2. Crear la Space

1. https://huggingface.co/new-space
2. Nombre: `hot-cold`. SDK: **Docker** → **Blank**. Hardware: **CPU Basic** (habilitado con PRO). Storage Bucket: apagado. Visibilidad: **Public** (Vercel tiene que poder llamarla).
3. **Create Space**.
4. En la Space: **Settings → Variables and secrets → New secret**, y cargá dos:
   - `MISTRAL_API_KEY`: tu key de Mistral.
   - `HF_TOKEN`: el token del paso 1.

## 3. Subir el backend a la Space (desde Ghostty, solo sube archivos)

```bash
cd ~/Desktop/hot-cold/backend
uvx --from huggingface_hub hf auth login
uvx --from huggingface_hub hf upload TU_USUARIO/hot-cold . . --repo-type space \
  --exclude ".venv/*" "bank/*" "data/*" ".env" "__pycache__/*" "scripts/*" "uv.lock"
```

Reemplazá `TU_USUARIO` por tu usuario de Hugging Face. En `hf auth login` pegá el token del paso 1.

La Space se construye sola (unos 10 minutos) y después arma el banco (alrededor de una hora la primera vez).
Para ver cómo va: `https://TU_USUARIO-hot-cold.hf.space/api/health` (campos `status` y `progress`).

## 4. Subir la web a Vercel

```bash
cd ~/Desktop/hot-cold/web
npx vercel login
npx vercel deploy --prod --build-env NEXT_PUBLIC_API_URL=https://TU_USUARIO-hot-cold.hf.space
```

La primera vez te pregunta a qué cuenta o equipo subirlo y el nombre del proyecto; aceptá lo demás con Enter.
Al final te da el link para compartir. Si la Space todavía está armando el banco, la página lo muestra con el porcentaje.

## Para tener en cuenta

- **Cambios en el backend**: repetí el paso 3. **Cambios en la web**: repetí el `npx vercel deploy --prod …` del paso 4.
- **La Space gratis se duerme** después de 48 horas sin uso. Cuando alguien entra, se despierta sola: baja el modelo y el banco guardado, y en unos minutos vuelve a estar lista.
- **La API key de Mistral** queda como secreto de la Space: no está en la web. Pero cada partida gasta tu cuota; si el link se comparte mucho, conviene una key propia del proyecto.
- **Para rehacer el banco** (por ejemplo, con más fotos): borrá el dataset `hot-cold-bank` en tu cuenta de Hugging Face y reiniciá la Space. El tamaño se cambia con la variable `BANK_SIZE` en la Space.
