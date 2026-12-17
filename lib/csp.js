// CSP 1단계: Report-Only (2026-12-17 보안 점검). 막지 않고 위반만 /api/csp-report 로 모은다.
// vercel.json headers 의 값과 이 파일의 값이 같아야 한다 — tests/csp.test.js 가 비교한다.
// 1~2주 보고를 보고 목록을 다듬은 뒤 경로별로(vibe-v2 → zzoom → 나머지) 강제 전환한다.
const BASE = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://www.gstatic.com https://docs.opencv.org https://cdn.tailwindcss.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
    "font-src 'self' data: blob: https://fonts.gstatic.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' data: blob: https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://tessdata.projectnaptha.com https://raw.githubusercontent.com https://fonts.googleapis.com https://fonts.gstatic.com https://blockly-demo.appspot.com",
    "worker-src 'self' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
    "frame-src 'self' blob: https://www.youtube.com https://firebasestorage.googleapis.com https://*.firebaseapp.com",
    "media-src 'self' blob: data: https://blockly-demo.appspot.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
];
const REPORT = 'report-uri /api/csp-report';
// 일반 화면: 같은 출처에서만 iframe 으로 넣을 수 있다(X-Frame-Options SAMEORIGIN 과 같은 뜻)
const CSP_REPORT_ONLY = [...BASE, "frame-ancestors 'self'", REPORT].join('; ');
// 학생·연수 화면(vibecoding·vibe-v2·calandar): 다른 곳에 넣어 쓰므로 frame-ancestors 를 두지 않는다
const CSP_REPORT_ONLY_EMBED = [...BASE, REPORT].join('; ');
module.exports = { CSP_REPORT_ONLY, CSP_REPORT_ONLY_EMBED };
