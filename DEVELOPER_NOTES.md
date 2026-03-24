# WA Labs Sender - Developer Notes

## Project Overview
This project is a WhatsApp marketing platform allowing bulk messaging with interactive buttons, lists, and media.

### Tech Stack
- **Frontend**: Next.js 14+ (App Router), Tailwind CSS, Lucide Icons.
- **Backend**: Node.js Express server (`src/wa-server/server.js`) handling WhatsApp connections.
- **Database/Auth**: Supabase.
- **WhatsApp Providers**:
  - **Baileys**: Used for local session management and QR code connection.
  - **Z-API (Current Focus)**: Used as the primary reliable delivery provider for interactive messages.

## Current Project State (READ THIS)

### 1. Z-API Integration
The system is currently configured to use **Z-API** for message delivery to bypass Baileys' limitations with interactive buttons.
- Configuration is in `.env.local`.
- Sending logic is in `src/wa-server/server.js` -> `sendZApiMessage`.
- Route: `POST /message/send` checks if `ZAPI_ENABLED=true` and routes accordingly.

### 2. The "Buttons" Issue 
We are facing a persistent issue where interactive messages (buttons/lists) sent via Z-API show as **"Não foi possível carregar a mensagem"** on WhatsApp Web.
- **Status**: The payload is being sent using the Z-API `Native Flow` endpoint (`/send-button-actions`).
- **Suspected Cause**: WhatsApp Web version compatibility or specific payload requirements for the "Native Flow" buttons when combined with media.
- **Recent attempt**: Unified text+media+buttons into a single payload with footers. Still failing on some clients.

### 3. Architecture
- The frontend initiates campaigns by calling the Express backend.
- The backend handles JID normalization (adding `@s.whatsapp.net`).
- **Flowcharts**: There is a base implementation of a flowchart builder in `src/app/fluxogramas/page.tsx` (WIP).

## How to Run

1. **Root**: `npm run dev` (Next.js)
2. **Backend**: `node src/wa-server/server.js` (Keep running for WhatsApp connectivity)

## Next Steps for You
- Debug the Z-API Native Flow payload to ensure 100% rendering on WhatsApp Web.
- Finalize the "Fluxogramas" management system (saving templates to Supabase).
- Improve the reports (relatórios) page to show real-time delivery status from Z-API webhooks.

---
*Created by Antigravity AI*
