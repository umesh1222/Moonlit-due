# Moonlit

A mobile-first late-night AI companion, confidence-building, and real-time direct messaging web application built with React, TypeScript, Express, Tailwind CSS, Firebase (Authentication & Cloud Firestore), WebRTC, and the Gemini API. Works seamlessly both **online** and **offline** as an installable Progressive Web App (PWA).

## Key Features

- **Adaptive AI Companion Chat**: Warm glassmorphism UI with dynamic mood lighting across 4 relationship dynamics (*Stranger*, *Close Friend*, *Crush*, and *Girlfriend*), 3 personality flavors, selectable companion persona & voice (*Girl* / *Boy*), and 5 portrait styles.
- **Multilingual Natural Texting**: Supports **Tenglish** (Telugu spelled in English letters), **English**, **Hinglish**, **Tanglish**, and **Auto-Match**, with natural human pacing and mode-appropriate affectionate words.
- **Live AI Audio & Video Calls**: Real-time conversational voice and video calls powered by the Gemini Live API over WebSockets, featuring live captions, camera streaming, and optional post-call confidence insights.
- **Direct Messages & Peer-to-Peer Calls**: WhatsApp/Messenger-style real-time two-way messaging between people using shareable 8-character invite codes and deep links, complete with typing indicators, read receipts, emoji reactions, and WebRTC peer-to-peer audio/video calls.
- **Memories & Private Conversation Insights**: Automatic and editable personal memories plus optional, private communication feedback outside the chat.
- **Online & Offline Support (PWA)**: Installable on mobile and desktop with Service Worker asset caching, persistent Firestore local IndexedDB caching with automatic cloud sync on reconnect, and a built-in local offline companion engine.
- **Owner Member Dashboard**: Real-time member analytics, active user counts, language/mode distribution, direct room tracking, and CSV export.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Lucide Icons, `vite-plugin-pwa`
- **Backend**: Node.js, Express, WebSockets (`ws`), `@google/genai`
- **Database & Auth**: Firebase Authentication (Google Sign-In) & Cloud Firestore with hardened security rules (`firestore.rules`)
- **Real-Time Calling**: Gemini Live API (AI calls) & WebRTC with Firestore signaling (Peer-to-Peer calls)

## Getting Started Locally

### 1. Prerequisites
- Node.js 20+
- A Gemini API key (`GEMINI_API_KEY`)
- A Firebase project with Google Authentication and Cloud Firestore enabled

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and add your Gemini API key:
```bash
cp .env.example .env
```
Update `.env`:
```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 4. Run in Development
```bash
npm run dev
```
The app runs at `http://localhost:3000`.

### 5. Build for Production
```bash
npm run build
```

## Project Structure

```text
├── public/                 # PWA icons & manifest assets
├── src/
│   ├── components/         # ChatView, OnboardingFlow, PeopleMessenger, AiCallModal, DirectCallOverlay, AdminDashboard, etc.
│   ├── hooks/              # useOnlineStatus, usePWAInstall
│   ├── lib/                # firebase.ts, directChat.ts, directCall.ts, api.ts, offlineCompanion.ts, offlineStorage.ts
│   ├── types.ts            # Shared TypeScript interfaces and theme configs
│   └── App.tsx             # Root application orchestration
├── server.ts               # Express server, Gemini API routes, and /ws/ai-call WebSocket bridge
├── firestore.rules         # Cloud Firestore security rules
├── firebase-blueprint.json # Firestore data model schema
└── vite.config.ts          # Vite & PWA Workbox configuration
```
