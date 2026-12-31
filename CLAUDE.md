# CLAUDE.md — AIroom 프로젝트 컨텍스트

## 이 파일의 용도
Claude Code 대화를 이어갈 때 빠르게 맥락을 잡기 위한 메모. 특히 진행 중인 **겨울방학 근무 현황 자동화** 기능에 관한 정보.

---

## 바이브코딩 (public/vibecoding.html) — 2026-07 개편

독립 페이지(SPA 아님, 단일 사본). 코드모스 스타일 스토리 학습으로 개편됨:
- **스토리 레이어**: 캐릭터(터틀=🐢 토토, 픽셀=🤖 픽셀), 챕터(행성)별 모험 지도(`openMissionSelector`), 미션별 스토리 인트로 모달, 챕터 내 순차 잠금(`isUnlocked`)
- **수학 UI**: LED 격자 좌표 라벨(`renderPixelGrid`), 목표 미니뷰 상시 표시(`renderTargetMini`), 실시간 일치율(`updateMatchMeter`), 터틀 목표 고스트 오버레이(`drawGhost`), 미션별 수학 돋보기(`TURTLE_STORY`/`PIXEL_STORY`의 `math`)
- **프롬프트 협력**: 프롬프트 예시 칩(`renderChips`), AI 생성 DSL 한국어 풀이(`glossLine`/`addCodeMsg`), 소크라테스식 시스템 프롬프트(TURTLE_PROMPT/PIXEL_PROMPT)
- **게임화**: 별 1~3개(`saveStars`, localStorage `turtle_stars`/`pixel_stars`), 누적 별(`updateStarTotal`), 색종이(`confetti`)
- 스토리/수학 텍스트는 미션 id 키의 `TURTLE_STORY`/`PIXEL_STORY`/`MAZE_STORY` 객체에서 관리 — 미션 추가 시 여기도 추가
- **미로 모험 모드** (3번째 모드, 2026-07): 탐정 토토가 격자 미로 이동, 순차·반복·선택 학습. `MAZE_MISSIONS` 12개(map ASCII, par 기반 별 채점), 엔진 전제: G 도착 즉시 성공/빈 칸 PICK no-op. 시뮬레이션 테스트: `node _check/maze-sim-test.js`
- **에셋**: `public/assets/vibe/` — 캐릭터 SVG 7종(토토4+픽셀3, 손제작), AI 생성 PNG/JPG 30여종(행성·관문·배경·UI, Nano Banana 배치 1~7차). 원본은 `gen/`(gitignore). 후처리: `node _check/postprocess*.js` (7차는 postprocess7.js — 남색 배경 키잉). 배치 제출은 node fetch가 TLS로 막히므로 `gen-assets7.js dump` → PowerShell Invoke-RestMethod 패턴 사용 (PowerShell 5.1은 `[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12` 강제 필요, 헤더 `x-goog-api-key`)
- **월드맵** (2026-07 개편): 에피소드 선택 단계 제거, `renderWorldMap()` 하나로 모드별 전체 챕터·스테이지가 한 길에. 챕터는 `ch-gate`(행성 관문+깃발)로 구분
- **효과음**: `playSfx(name)` — WebAudio 합성 7종(파일 없음), 헤더 🔊 토글(localStorage `vibe_muted`)
- **학생 비로그인 접근**: server.js `requireAuthOrVibe` — `X-Vibe-Client: vibecoding` 헤더 + IP 분당 30회 제한으로 학교검색/AI채팅/진도 API 개방
- **온보딩**: 첫 접속 시 토토 6장면 행동형 투어(`startTour`), localStorage `vibe_onboarded`
- **미로/스튜디오 모드** (3·4번째 모드): 미로=순차·반복·선택 12미션, 스튜디오=자유 게임 창작. 테스트 스위트 6종: `_check/{check-vibe,grader-test,maze-sim-test,studio-parse-test,turtle-closure-test,maze-parse-robust-test}.js` — vibecoding 수정 시 전부 실행할 것
- **학습 진도**: 학생 식별(localStorage `vibe_student`) + 서버 `vibe-progress` 컬렉션(PATCH /api/vibe-progress/items/:id 업서트), 타이틀 화면에 교사 뷰(CSV)
- **환경변수**: 필수 = UPSTASH_REDIS_REST_URL/TOKEN, GROQ_API_KEY(AI 채팅). 선택 = GROQ_API_KEY_2~4(폴백), DATA_GO_KR_KEY(날씨), FIREBASE_* 6종
- 남은 에셋 희망사항: 효과음(성공/별 획득), 음소거 토글

---

## 바이브코딩 v2 (/vibe-v2/) — 2026-09 재설계

v1(`public/vibecoding.html`)과 별개인 새 앱. **상태·다음 할 일은 `docs/vibe-redesign-2026-09-26/HANDOFF.md`가 단일 기준** — 먼저 읽을 것.
- 클라이언트 `public/vibe-v2/`(ES 모듈, 빌드 없음), 서버 `lib/vibe/`(ESM, `server.js`가 `/api/vibe`에 지연 mount). **API는 `VIBE_V2_API=1`일 때만** 켜지고,
  꺼져 있으면 `/api/vibe/health`만 200 `{ok:false}` — 클라이언트는 로컬(IndexedDB) 저장 + mock AI로 동작한다.
- 모드: 카드(1~2학년 별까지 가기·도형) / 게임 공방(studio) / 거북이·픽셀·미로(learning). 조립은 `public/vibe-v2/app.js`.
- AI 후보 적용은 모드가 `ctx.generation.apply(job)` — 서버 멱등 반영 후 로컬 store에도 적용(undo 유지). 서버가 발급한 작품 id는 클라이언트에 노출하지 않는다(Job.projectId는 로컬 id).
- 검사: `npm test`, `npm run test:vibe:integration`, `npm run eval:vibe:mock`, `npm run test:vibe:e2e`(Python Playwright 필요). Node 22에서도 통과해야 한다.

## 가정통신문 번역기 — 문서 번역 엔진 (2026-09-29 개편)

AI 실험실 → 가정통신문 번역기(PDF·HWPX·HWP). multicultural-board 의 튜닝된 번역 파이프라인
(`lib/groq-translate.ts`·`translation-quality.ts`·`xmlI18n.ts`)을 이식했다. **모델은 기존 Groq 체인(`GROQ_FALLBACK_MODELS`) 그대로**, 엔진만 바꿨다.
- **서버 엔진** `lib/doc-translate.js` — Express·Groq 비의존(`callModel` 주입). `/api/translate` 는 이걸 부르기만 한다. 요청/응답 모양은 예전 그대로(+`stats`).
  ① JSON 모드 `{"items":[..]}`→`{"out":[..]}` (옛 `[0] 문장` 번호 파싱 폐기) ② **개수가 다르면 응답 통째 폐기 → 다음 모델**(억지 정렬 금지)
  ③ 모델별 품질 게이트: 합격률 80% 미만이면 다음 모델, 전부 미달이면 최선 결과 + 불합격 항목만 원문 ④ 배치 40개·3200자 상한 ⑤ max_tokens = 원문 글자×3(1500~8000).
  모델별 시도를 위해 `callGroqWithFallback(body, {models:[m]})` — 키 순회는 그대로 유지.
- **품질 규칙 단일 기준** `public/lib/translate-quality.js` — 브라우저(`window.TranslateQuality`)와 서버(`require`)가 **같은 파일**을 쓴다.
  `validateTranslation(orig, tr, {targetLang})` 은 `{ok, valid, reason}` — 비한국어 번역에 한글이 30% 넘게 남으면 `hangul_residue`.
  **언어 가드**(mul `langGuard.ts` 이식): 대상 언어가 아닌 문자 체계(크메르어 속 한자·태국어 등 — 실측됨)가 20% 이하면 `scrubForeignScript`로 걷어내고, 넘으면 `foreign_script` 불합격. 한글은 이름일 수 있어 여기서는 허용.
- **gpt-oss + JSON 모드 함정**: 추론 토큰이 max_tokens 를 먹어 JSON 이 잘리면 Groq 가 400 `json_validate_failed`. 대응 3단: `reasoning_effort:'low'` → 400 이면 `failed_generation` 회수 → 그래도 안 되면 같은 모델 일반 모드 재시도. `stats.trace` 로 시도 결과를 볼 수 있다.
- **HWPX** `public/lib/translate-hwpx.js` — 추출 전 `mergeHwpxRuns`(같은 run 속성 + 사이 공백뿐인 단순 run 만 합침. 문단·서식 경계는 안 넘음).
  `unescapeXml` 은 `&amp;` 를 마지막에 푼다(먼저 풀면 이중 디코딩으로 XML 파손).
  ⚠ **`zip.remove('폴더/')` 는 폴더 안 파일까지 재귀 삭제한다.** `zip.file()` 기본값이 `Contents/` 폴더 항목을 만들고, serialize 가 폴더 항목을 remove 로 지우면서
  본문·헤더가 통째로 사라진 HWPX 가 나가고 있었다(2026-09-29 발견, 이전부터 있던 버그). 치환은 `createFolders:false`, 폴더 항목 정리는 `delete zip.files[n]`.
- **폰트** `TranslateAutofit.fontForLang(lang)` — km=Khmer UI, 라틴·키릴=Arial, 한중일=**함초롬바탕**(예전 '함초롱바탕'은 오타라 교체가 무효였다).
- 테스트: `node _check/doc-translate-test.js` (가짜 모델로 엔진 규칙 + 실제 템플릿 HWPX 왕복). 번역 코드 수정 시 실행할 것.

## 학교 공간 (/hub, 2026-10-15) — 백암이와 독립된 다학교 서비스
`a-iroom.vercel.app/hub` — 백암이 접근 코드를 몰라도 쓰는 학교별 공간. 같은 서버·같은 코드, **학교마다 데이터 공간 분리**(`lib/hub/index.js`).
- **로그인**: `/hub` 에서 NEIS 학교 검색(`/api/hub/neis`) → 관리자가 등록한 학교만 선택 가능 → 학교 코드(학교당 하나, PBKDF2 해시만 저장). 세션 `hub:session:<token>`(12시간), 화면 열쇠 localStorage `hub_token:<학교코드>`.
- **관리자**: `/hub/admin` — 백암이 관리자 코드(`settings.json` adminHash, 백암이와 같은 확인)로 로그인, 열쇠 `hub_admin_token`. 학교 등록(NEIS 선택+코드)·코드 바꾸기·정지·삭제(이름 확인, 데이터까지 선택)·모든 학교 채용 열기(대리 작업 가능, 전체 권한)·백암이 채용 옮기기.
- **미등록·정지 학교는 사용 불가**: 로그인 거절, 정지 학교는 학교 세션·위원 링크 API 모두 403(관리자만 열람).
- **저장**: 학교 목록 `hub:schools`(JSON 한 덩어리), 학교 채용은 `prefixedRedis(redis, 'hub:<학교코드>:')` 위 채용 저장소. 로컬은 `data-hub/`(gitignore).
- **채용 화면 재사용**: `/hub/s/<학교코드>/recruitment` 는 `public/hub/recruitment.html` 이 `window.RECRUIT_CTX`(API `/api/hub/s/<id>/recruitments`·페이지 주소·토큰 열쇠·로그인 주소)를 정하고 `/recruitment/app.js` 를 그대로 쓴다. 위원 초대 링크는 `createRouter({ pagePath })` 로 학교 공간 주소.
- **백암이 채용 이관**: 관리자 '옮기기' → 백암이 채용(원본 유지)을 학교 공간에 복사 + `hub:migrated-baekam` 기록. 이후 `/recruitment`(옛 위원 링크 포함, #invite 유지)는 그 학교 공간으로 302.
- **로그인 잠금 공유**: 학교·관리자 로그인 모두 `loginLockGate`(기기 10·IP 30).
- **학교 공간 넓히기**: `public/hub/school.html` 의 도구 카드에 새 도구를 더하고, 데이터는 학교 접두사 저장소를 쓴다.
- 테스트: `node --test tests/hub.test.js`, 브라우저 `python tests/hub_e2e.py http://127.0.0.1:3195 admin1234`(server.js 로컬 실행 후).

## 시연용 카피본 (/copy, 2026-09)

`a-iroom.vercel.app/copy` — 로그인 없이 누구나 모든 기능을 써 보는 공개 시연본. 같은 서버·같은 코드, **데이터 공간만 분리**. (/posting은 읽기 전용 데모, /copy는 쓰기까지 되는 완전한 사본)
- **서버**: `/api/copy/*` 요청을 `/api/*`로 재작성 + AsyncLocalStorage(`nsStore`)에 'copy' → `readData/writeData`는 Redis 키 `copy:<key>`, 로컬 파일은 `data-copy/`, 초기값은 `defaults-copy/`에서만 읽음(실데이터 폴더 절대 안 읽음). `withRedisLock`도 `nsKey`로 분리. `validateSession`은 카피본이면 항상 관리자 세션.
- **카피본에서 막힌 것**(`COPY_BLOCKED`): /api/admin/*(접속 코드·세션), mail, bap(Firestore 직접 사용), vibe 서버(v2 API), posting, 채용의 google·archive·maintenance.
- **자동화 프로그램도 카피본에서 동작**: `/copy/recruitment`(채용 — 별도 저장소 `copyRecruitStore`, Redis `copy:recruitment:*`, 초대 링크는 X-Recruitment-Token이면 위원으로 처리), `/copy/rental`(교구 대여소 — `nsRedis`로 사진·잠금 키 분리), `/copy/calandar`(입장코드 1111), `/copy/vibecoding`. 각 페이지 `<head>`의 카피본 스크립트가 저장소 접두사·fetch·history·링크/이미지 주소를 /copy·/api/copy로 바꾼다. 메인 화면 시연 바의 「🧰 자동화 프로그램」 목록. 급식일지·메일은 목록에 '시연 제외'로만 표시.
- **자동화 프로그램 가상 데이터**: 로컬 서버(Redis 없이)를 띄우고 `node scripts/build-copy-apps-seed.js http://localhost:3138` — 실제 API로 채용 2건·교구·대여·캘린더를 등록해 `defaults-copy/recruitment-samples.json`, `rental-*.json`, `calandar-demo.json` 생성. 채용 샘플은 초기화·최초 접근 시 `seedCopyRecruitments`가 넣는다.
- 카피본 메인 화면은 실제 학교 전화·주소·「📊 학교 현황 바로 가기」(구글 시트) 링크를 가상 정보로 바꾸거나 뺀다. **AI**(chat·pptx·translate)는 실제 연결 + IP당 분당 5회·전체 하루 300회(`copyAiAllowed`).
- **초기화**: `POST /api/copy-reset`(카피본 요청에서만 동작) → defaults-copy/*.json으로 전부 덮어씀. 화면 상단 시연 바의 「↺ 시연 데이터 초기화」 버튼. 자동 초기화는 없음(사용자 결정).
- **화면**: 두 SPA `<head>` 맨 앞 스크립트가 `/copy` 경로에서 `window.IS_COPY` 설정 → Storage.prototype get/set/remove 키에 `copy:` 접두사(같은 도메인이라 실서비스 백업과 섞이면 pick()이 실데이터를 카피본 서버로 복원할 수 있음 — 절대 제거 금지), fetch `/api/`→`/api/copy/`, `/defaults/`→`/defaults-copy/`. Firebase 업로드는 `copy/` 경로 아래로만, 실서비스 파일 삭제 금지. 서명·배포 공유 링크는 `/copy/sign/…`, `/copy/doc/…`. 링크형 탭(교구 대여소·채용)은 숨김.
- **가상 데이터**: `node scripts/build-copy-seed.js` → `defaults-copy/` (가상 학교 새봄초, 2026년 10월). 새 컬렉션을 추가하면 이 스크립트에도 추가할 것. `data-copy/`는 gitignore.

## 연수 챙김이 (연수 관리 탭 → 🔔 연수 챙김이 하위탭, 2026-09)

구글 설문+앱스크립트 OCR+시트 iframe 방식(연수이수취합)을 백암이 안으로 옮긴 것. 두 SPA 모두 첫 하위탭(`training-v2`, 기본 활성).
- **데이터**: `training-tracker.json` 오브젝트 `{config:{columns:[{id,name,keywords[],exclude[],mode:'any'|'all'}],integratedMin,hiddenStaffIds}, people:{staffId:{name,integrated:{certNo,date,fileUrl..},cells:{colId:{mark:'V'|'',certNo,date,fileUrl,filePath,fileName,src:'pdf'|'import'|'manual',at,by}}}}}`. config가 null이면 프런트 `TT_DEFAULT_COLUMNS`(원본 앱스크립트 24개 항목·키워드) 사용.
- **명단 = 앱 공용 명부** (`clAllStaff()` = staff 18 + checklist-extra-staff 15). 사람 키는 명부 id. 명단 관리 모달에서 고친 직위·이름은 PATCH /api/items/{staff|checklist-extra-staff}/:id로 저장 → 다른 탭에도 반영. 표에서만 빼기 = config.hiddenStaffIds.
- **서버**: `PATCH /api/training-tracker/people/:staffId` (사람 단위 머지, cells 값 null=삭제), `PUT /api/training-tracker/config` (people 유지 — 열 삭제해도 기록 남음). GET/POST는 DATA_ROUTES.
- **PDF 처리는 전부 브라우저**: pdf.js(텍스트+페이지 캔버스 미리보기) → 글자 15자 미만이면 tesseract.js(kor, jsdelivr) OCR. 조건어 매칭은 공백 제거 후 includes. 통합연수 = 매칭 항목 수 ≥ integratedMin(기본 12) → 칸에 V. PDF 속 명부 이름이 한 명만 보이면 이수자 자동 선택. 원본 파일은 Firebase Storage `training-tracker/{staffId}/`(미연결 시 건너뜀).
- **시트 이전 완료(2026-09-28)**: 기존 '이수현황 게시용' 구글시트 기록(30명·643칸)을 한 번 옮긴 뒤 가져오기 기능은 제거함. 구글 설문·시트는 더 이상 쓰지 않음. 개인 이수번호가 들어가므로 데이터를 defaults에 넣어 커밋하지 말 것(공개 저장소).
- **엑셀** (`ttOpenExport`): 전체 현황 / 항목별 등록부(이름·이수 여부·구분·이수번호·이수일) / 전체+항목마다 시트 중 선택. 항목 제목 클릭 창에서도 그 항목만 받기 가능. exceljs(cdnjs) 동적 로드, 틀 고정. 실패 시 CSV.
- 코드: 두 SPA의 `// ===== 연수 챙김이 (tt*) =====` 블록, CSS `tt-` 접두사, 모달 `ttUploadModal/ttColumnsModal/ttRosterModal/ttInfoModal`.

## 화면 디자인 — 교무수첩(A안) 스위치 (2026-12-17)
- 디자인은 `public/design/` 한 곳에 있고 모든 규칙이 `html[data-design="a"]` 아래에만 걸린다. 두 SPA 의 화면 코드는 그대로 쓰고 겉모습만 입힌다.
- 켜고 끄기: 관리자 로그인 → 관리 모드 → 서버현황 → 화면 디자인. 서버 값은 `settings.json` 의 `design`(old/a, 기본 old), 읽기 `GET /api/design`, 바꾸기 `POST /api/admin/design`. 문제가 생기면 푸시하지 말고 여기서 예전 화면으로 되돌린다.
- 미리보기: `/copy?design=a` (`/copy/?design=a` 는 주소가 바뀌며 값이 사라진다).
- 로더 원본은 `public/design/loader.inline.js`. 고치면 `public/index.html` 과 `index.html` 에 같은 내용으로 넣어야 한다(시험이 비교한다). 디자인 파일을 4초 안에 못 받으면 예전 화면으로 보인다.
- 사용자가 쓴 글과 이모지는 지우거나 바꾸지 않는다. 컬러 이모지는 자체 글꼴(`assets/line-emoji.woff2`)로 선 그림처럼 보이게만 한다.
- 새 탭을 만들면 `public/design/icons.js` 에 아이콘을 더한다. 없으면 저장된 아이콘이 그대로 나온다.
- 검사: 커밋한 뒤 `npm run gate`(기존 시험, 화면·저장·장애 시험, 저장 요청 비교). Python 과 playwright 가 필요하고 결과는 저장소 밖 `~/work/AIroom-gate/` 에 남는다.
- 운영 푸시: 감사 2회 통과 → `node scripts/approve.js <감사1> <감사2>` → `git -c core.hooksPath=scripts/hooks push origin HEAD:main HEAD:claude/school-admin-portal-APgza`.

## 순찰일지 탭 (patrol, 2026-07)

방학 중 교내 순찰 대장(구글시트 「순 찰 일지」 대체). DEFAULT_TABS order 15, 빌트인.
- **데이터**: `patrol-log.json` — 오브젝트 `{config, days}` (배열 아님 → ARRAY_COLLECTIONS 미등록).
  config = 기간·요일·times·checkItems(수정분교 순찰 확인 사항 7항목 기본값)·rotation·holidays 등.
  days = `{ "YYYY-MM-DD": {date, name, staffId, rounds:{회차idx:{status:'ok'|'issue'|null, memo, at, sign:{img,at,name}}}, confirm:{img,name,at}} }`. 서명 img는 240×90 PNG dataURL. **순찰자 서명은 회차(시간)별**, **이상 여부도 회차별 일괄 체크**(checkItems는 상단 참고용 목록 — 항목별 체크 아님). 구 스키마의 day 레벨 `sign`·회차 `items` 배열은 읽기 호환만 유지(plRoundStatus/plBatchTargets).
- **서버 라우트**: `PATCH /api/patrol-log/days/:date` (하루 단위 저장, 분산 락), `POST /api/patrol-log/setup` (config+days 교체 — 기존 기록 삭제). POST는 DATA_ROUTES 자동. **GET은 DATA_ROUTES보다 앞에 커스텀 등록** — Redis 값이 빈 껍데기(config null + days 빈)면 defaults/patrol-log.json으로 자가 복구(seed race 대응). 공휴일은 기존 `/api/winter-schedule/holidays` 재사용.
- **프런트**: `pl*` 함수군 (renderPatrol, plSubmitSetup, plOpenSign, plSignInit 캔버스 등) — **두 SPA 파일 모두 동일 적용됨**. 본인 식별은 방학근무·확인대장과 같은 localStorage `airoom_ws_staffId/name` 공유. 명단은 `clAllStaff()`(staff+checklist-extra-staff) 재사용.
- **세팅(관리모드)**: 기간+순찰 요일(기본 화·금)+공휴일 자동 제외+순찰시간(기본 8:50/12:50/15:00)+점검항목+순찰자 순번(쉼표 구분, 라운드로빈 자동 배정). 재세팅 시 기록 전부 삭제 경고.
- **서명**: 포인터 이벤트 캔버스(마우스+터치). 순찰자 서명 = **회차(시간)별로 각각**, 본인/관리자만 — 카드 헤더에 n/총회차 진행 배지. 확인자 서명 = 하루 1회, 관리모드, 직위+성명 입력(교장/교감 칩 자동 노출), **일괄 확인 서명** = 순찰 기록 있고 확인 전인 날 전체에 한 번에 적용.
- **GitHub Pages 미러**: `kwonjungu.github.io/AIroom/`이 루트 `index.html`을 정적 서빙. github.io에서 열리면 fetch 래퍼가 `/api`·`/defaults` 요청을 `a-iroom.vercel.app`으로 보냄(server.js CORS 허용, 두 SPA 공통). `.nojekyll`로 Jekyll 빌드 우회(순찰 커밋부터 빌드 errored였음).

## 함께 만드는 문서 탭 (codocs, 2026-09) — 실시간 공동 편집 시트

구글 스프레드시트 대체. "본교/분교 나눠서 IP 대장을 본인이 확인해서 넣도록"(이원빈 교사 요청)이 최초 요구.
DEFAULT_TABS order 16, 빌트인. **Redis가 아니라 Firestore를 쓴다** — 전체-JSON 저장인 Redis로는 동시 편집이 서로를 덮어쓴다.

- **구현 파일**: `public/lib/codocs.js` **단 하나** (ES 모듈, ~1,000줄).
  두 SPA에 코드를 복붙하지 않는 유일한 기능이다. SPA 쪽에는 4가지만 들어간다:
  ① DEFAULT_TABS 항목 ② `<div class="page" id="page-codocs"></div>` ③ 모듈 로더 `<script>` ④ `window.CODOCS_HOST` 브리지.
  **로더가 host별로 경로를 바꾼다** — GitHub Pages는 레포 루트가 `/AIroom/` 하위라 절대경로 `/lib/...`가 빗나가므로
  github.io면 `public/lib/codocs.js`(상대), 그 외에는 `/lib/codocs.js`.
- **브리지가 필요한 이유**: SPA의 `authToken`·`isAdmin`·`staff`는 전부 `let` 선언이라 **window에 안 붙는다**.
  별도 모듈에서 볼 수 없어 `window.CODOCS_HOST`에 게터로만 노출한다. 새 값이 필요하면 여기에 게터를 추가할 것.
- **Firestore 스키마** (프로젝트 `airoom-ebce3`, **DB명 `kwon`** — `getFirestore(app,'kwon')` 필수, FIREBASE_SETUP.md 참고):
  - `codocs_sheets/{sheetId}` = `{title, icon, desc, scopes:['본교','수정분교'], editPolicy, locked, columns:[{key,label,type,width,options?,def?}], order}`
  - `codocs_sheets/{sheetId}/rows/{rowId}` = `{scope, cells:{colKey:값}, owner, order, updatedBy, updatedAt}`
  - `codocs_sheets/{sheetId}/presence/{clientId}` = `{name, scope, cell:'rowId:colKey', ms}` (20초 하트비트, 60초 지나면 무시)
- **동시 편집이 안 깨지는 이유**: 셀 저장이 `updateDoc(row, {['cells.'+key]: v})` — **필드 단위 병합**이라
  같은 행의 다른 칸을 둘이 동시에 고쳐도 서로를 덮어쓰지 않는다. 행 단위 통째 저장으로 바꾸지 말 것.
- **편집 권한**: 본인 식별은 방학근무/확인대장/순찰과 같은 localStorage `airoom_ws_staffId/name` 공유.
  소속은 staff.json의 position에 '수정'이 있으면 수정분교로 추정하고, `airoom_codocs_scope`로 수동 덮어쓰기 가능.
  `editPolicy` = `scope`(본인 소속 구분만·기본) / `owner`(본인이 만든 행만) / `all`. 관리 모드는 전부 편집.
- **시트 형식 개발**: 관리 모드 → ⚙️ 시트 설정에서 열 추가·삭제·순서·타입(텍스트/긴글/숫자/IP/MAC/선택/날짜/교직원/체크/순번)·
  선택지·기본값·구분(탭)·권한을 편집. 새 시트는 `IP 대장`/`물품 대장`/`빈 시트` 템플릿에서 시작(`TEMPLATES`).
- **업로드**: 📥 파일로 만들기 / 파일 추가 — xlsx·csv·tsv 드래그, 또는 엑셀·구글시트에서 복사한 표를 그대로 붙여넣기.
  첫 줄=열 제목, 열 타입 자동 추정(`guessType`), '구분 열' 지정 시 본교/분교로 자동 분리.
  xlsx 파싱은 전역 JSZip(SPA가 CDN으로 이미 로드) 사용. CP949 CSV는 깨짐 문자 수로 감지해 euc-kr로 재해석.
- **내보내기**: 엑셀(자체 최소 xlsx 생성, inlineStr 방식) / CSV(BOM 포함) / 📋 시트로 복사(TSV → 구글 스프레드시트 A1에 붙여넣기) / 인쇄(A4 가로).
- **구분 탭에 '전체'는 없다**(2026-09-07 요청). 항상 한 구분만 보고, 첫 렌더에서 본인 소속으로 자동 선택된다
  (`scopeFilter`는 null로 시작 → `scopeTabs`에서 결정). 시트 `scopes`에 없는 구분을 가진 행이 있으면 그 탭도 붙여
  행이 영영 안 보이는 일을 막는다(`orphan`). 표에서 구분 열은 뺐지만 **내보내기에는 남긴다**.
- **교직원 열은 `staff`(이름) + `position`(직위) 두 개로 쓴다.** 이름을 고르면 직위가 명부에서 자동으로 따라온다
  — 폼은 `syncPosition()`, 표 셀 편집은 `saveCell()`이 같은 패치에 직위를 얹는다. 짝은 `staffColOf`/`positionColOf`가 찾고,
  `positionColOf`는 타입이 1순위·라벨(직위/position)이 2순위라 옛 시트도 열 이름만 맞으면 동작한다.
- **사진으로 보는 작성법**(`openManual`): 툴바 `📖 작성법` + 등록 폼 안 링크. 대상이 윈도우를 잘 모르는 선생님이라
  용어 설명 없이 "무엇을 누르면 무엇이 나온다"로만 썼다. 사진은 실제 교내 PC 화면 `public/assets/codocs/manual-1~7.png`.
  IPv6(fe80::…)와 헷갈리지 않게 **IPv4 주소**를 명시하고, 자산번호는 **본체에 붙은 라벨**을 보고 적으라고 안내한다.
  이미지 경로는 `ASSET_BASE`가 host별로 갈라준다(모듈 로더와 같은 이유 — GitHub Pages는 레포 루트가 `/AIroom/` 하위).
  폼 각 칸 아래 한 줄 안내는 `fieldHint()` — IP·자산번호·장소·직위에만 붙는다.
  ⚠ 모달의 명령은 스크린샷과 같은 `ipconfig /all`로 맞춰 둔다. 사진과 화면이 다르면 안내가 무용지물이 된다
  (`| clip` 빠른 방법은 매뉴얼 하단에만 둔다).
- **학교 사용자 설정(명부)**: 관리 모드 → 👥 학교 사용자. `codocs_members/{id}` = `{name, position, scope, order}`.
  **이름·직위·소속의 단일 기준**이며, 비어 있으면 SPA의 staff.json(+확인대장 추가 인원)으로 폴백하고
  모달을 열면 그 명단으로 초안을 채운다(문서 id는 staff.json의 `s1`… 을 그대로 써서 `airoom_ws_staffId` 호환 유지).
  저장 시 `resyncAll(renames, moved, roster)` 이 도미노로 반영한다:
  ① 이름이 바뀐 사람 → 모든 시트의 교직원 타입 셀·`owner`·`updatedBy` 치환
  ② 소속이 바뀐 사람 → 그 사람이 담당(교직원 열 첫 값, 없으면 owner)인 행의 `scope` 이동
  ③ 명부에 새로 생긴 소속 → 각 시트 `scopes`에 추가(기존 구분은 지우지 않는다 — 행이 붕 뜬다)
  ④ 모든 시트 행을 `sortRowsByRoster()`(소속 순서 → 명부 순번 → 기존 order, 안정 정렬)로 재정렬해 `order` 재부여
  본인 이름이 바뀌면 localStorage 식별값도 따라가고, 명부가 기준이 되므로 `airoom_codocs_scope` 수동 지정은 해제한다.
- **내 IP 확인 버튼**: IP 타입 열이 있는 시트에만 툴바에 뜬다(행 메뉴 ⋯ 에도 있음).
  ⚠ **브라우저는 사설 IP를 안 알려준다** — 크롬·엣지가 WebRTC 후보를 mDNS(`xxxx.local`)로 가린다. 그래서 2단:
  ① WebRTC ICE 후보 긁기(`localIps`, 1.5초 타임아웃) — **주소를 얻으면 클릭 없이 IP 칸을 바로 채운다.**
     기본 크롬·엣지는 mDNS로 가려 못 얻고, 그 경우 이 칸은 아예 안 뜬다. 학교 PC에 크롬 정책
     `WebRtcLocalIpsAllowedUrls`(대상 URL 2개)를 걸면 진짜로 자동이 된다 → `docs/school-pc-ip-policy.md`.
     단 WebRTC로는 **IP만** 얻는다. 서브넷·게이트웨이·MAC은 여전히 ②가 필요하다.
  ② **`cmd /c "ipconfig /all | clip"` 결과 붙여넣기(`parseIpconfig`)** — 실무에서 이게 제일 확실. 한/영 ipconfig·ifconfig·ip addr 지원,
     169.254(자동 구성)·루프백 제외, 게이트웨이 있는 어댑터 우선, MAC은 콜론 표기로 통일.
  읽어낸 값은 `netFieldMap()`이 열 타입(ip/mac)과 key·라벨(서브넷/게이트웨이)로 짝지어 채운다.
  **모달 하나가 곧 행 입력 폼이다** — 붙여넣으면 네트워크 칸만 자동으로 차고(`applyNet`), 장소·기기종류 등
  나머지 칸은 같은 창에서 이어서 적은 뒤 맨 아래 **➕ 행 추가**로 한 번에 저장한다(`saveIpRow`).
  폼은 시트의 `columns`에서 그때그때 만들어지므로 열을 바꾸면 폼도 따라 바뀐다. 새 행이면 교직원 칸=본인,
  날짜 칸=오늘로 미리 채운다. 저장 전에 `cellError`로 IP 형식·중복을 막는다.
  행 메뉴 `⋯ → 📝 기기 정보 수정`은 같은 폼을 기존 값으로 열어 수정 저장한다.
  공인 IP 표시와 `GET /api/whoami` 라우트는 **뺐다** — 기기별 대장에 적을 값이 아닌데 맨 위에 크게 띄워 혼란만 줬다(2026-09-07 사용자 지적).
- **테스트**: `node _check/codocs-test.mjs` — CSV 파서·타입추정·셀검증·ipconfig 파싱·명부 재정렬·xlsx 왕복 47케이스.
  xlsx는 **exceljs(제3의 구현)로 다시 읽어** 검증한다. codocs.js 수정 시 반드시 실행할 것.

### ⚠️ vercel.json에 rewrite를 다시 넣지 말 것 (2026-09-07)
`{"rewrites":[{"source":"/(.*)","destination":"/server.js"}]}` 는 **빌더가 바뀌면서 경로 자체를 `/server.js`로**
바꿔 전달하게 됐다. 그 결과 모든 `/api/*`가 Express 404(`Cannot GET /server.js`)가 되어 로그인부터 막혔다.
같은 소스인데 9/1 빌드는 정상, 9/7 빌드는 전멸 — 소스가 아니라 빌더 차이다.
package.json에 `main`/`start`가 있어 Vercel이 Node 서버로 인식하므로 **rewrite 없이(`{"version":2}`)** 두면 된다.
정적 파일은 CDN이 `public/`을 앞에서 서빙하고, 나머지는 전부 server.js로 들어온다.
검증 요령: 프로덕션 브랜치 말고 `main`에만 먼저 푸시 → `gh api repos/kwonjungu/AIroom/deployments`로 프리뷰 URL을 얻어
`/api/health`를 때려보고 200이면 그때 프로덕션 브랜치에 푸시.

### ⚠️ 배포 전 반드시 할 일
**`firestore.rules`를 Firebase 콘솔에 게시해야 동작한다.**
게시 전에는 탭이 `permission-denied`로 막히는데, 이때 `showRulesHelp()`가 **화면에서 바로 해결하는 3단계 안내**를 띄운다
(규칙 전체 복사 버튼 + 콘솔 직링크 + 규칙 원문 펼쳐보기). 규칙 원문은 public 레포의 raw URL에서 받아온다.
⚠ 콘솔 규칙 편집기 주소는 `.../firestore/databases/kwon/security/rules` — 경로에 `security`가 들어가고, DB는 `(default)`가 아니라 `kwon`이다. 둘 중 하나만 틀려도 엉뚱한 화면이 열린다.
게시 전에는 시트 목록이 `permission-denied`로 비어 보인다. `codocs_sheets` 규칙이 파일 하단에 추가되어 있음.

### 함정
1. **원격 스냅샷이 수시로 `render()`를 부른다.** 편집 중이던 `<input>`이 날아가지 않도록 `edit` 상태를 들고 있다가
   `reopenEditor()`로 입력값·캐럿까지 되살린다. 스크롤 위치·검색창 포커스도 같은 이유로 보존한다.
2. **`commitEdit()`이 `render()`를 유발하므로 그 전에 잡아둔 `<td>` 참조는 끊긴다.** `openEditor`는 커밋 후 `tdOf()`로 다시 찾는다.
3. `presence`는 창을 닫아도 지워지지 않을 수 있어(`beforeunload`의 비동기 삭제는 보장 없음) **60초 staleness 필터**로 거른다.
4. 탭을 벗어나면 `switchPage`가 `window.codocsClose()`를 불러 하트비트를 멈춘다 — 안 그러면 안 보는 사람도 계속 쓰기가 발생한다.

---

## 학습도약 계절학기 탭 (doyak, 2026-12-31) — 일자별 출석·수업 내용

- **파일**: 화면 `public/lib/doyak.js`(두 SPA 공용, `switchPage`의 `doyakTab()`이 처음 열 때 import), 서버 `lib/doyak.js`, 한글 `lib/doyak-hwpx.js` + `templates/doyak-record-template.hwpx`(운영계획서 붙임1 양식), 시험 `tests/doyak.test.js`.
- **저장**: Redis `doyak` = `{config, records:{"A|2027-01-04":{teacher, periods[4]{content,att,notes}, sign, rev, updatedAt}}}`. 반+날짜 한 장 단위 PATCH, `rev`가 다르면 409(화면이 어느 쪽을 남길지 묻는다). `DATA_ROUTES`(전체 덮어쓰기)에는 넣지 않는다.
- **명단은 저장소에 넣지 않는다**(공개 저장소). 관리자가 "명단 설정"에 글로 붙여 넣는다. 형식은 `parseSetup`. 다시 저장해도 이미 쓴 기록은 남는다.
- 서명 그림은 GET 응답에 싣지 않고(`hasSign`만) 한글 파일에만 넣는다. 지도교사 이름이 바뀌면 서명을 지운다.
- 미리보기·인쇄는 `/zzoom/convert/index.js`(rhwp)를 그대로 쓴다. 한글 양식은 하루 1쪽 고정(`BODY_H`), 학생 수에 맞춰 행 높이와 글자 크기가 줄어든다.

## 공용 캘린더 예시 (/calandar) — 2026-09

바이브코딩 연수 **6칸(서버 활용)** 에서 "여럿이 같이 쓰는 앱"을 보여 주는 시연용 페이지.
학교 업무 기능이 아니다. 수업 중 아무나 열어 적어 보는 자리다.

- **파일**: `public/calandar.html` **하나뿐**. 독립 페이지(SPA 아님)라 두 SPA 동기화 규칙과 무관하다.
- **라우트**: `GET /calandar`(오타 대비 `/calendar` 도 같은 화면) + `GET/POST /api/calandar`, `DELETE /api/calandar/:id`.
  **DATA_ROUTES 에 넣지 않았다** — 그쪽은 `requireAuth` 라서 비로그인 학생이 못 쓴다. KV_KEYS 에만 등록한다.
- **데이터**: `calandar-demo.json` → Redis 키 `calandar-demo`. `{ events: [{id, day, title, author, owner, createdAt}] }`.
  업무 데이터와 키부터 분리돼 있다.
- **인증 대신 입장코드**: `X-Room-Code: 1111` 헤더가 없으면 401. `requireRoomCode` 가 IP 분당 60회 제한도 건다
  (vibecoding 의 `requireAuthOrVibe` 와 같은 발상).
  **문지기일 뿐 자물쇠가 아니다** — 화면에 개인정보를 적지 말라고 띄워 두는 이유다.
- **쓰기 제한**: 제목 40자·이름 12자로 잘라 저장, 하루 40개·전체 800개 상한(넘으면 오래된 것부터 버림),
  날짜는 `YYYY-MM-DD` 만. 쓰기는 전부 `withRedisLock('calandar-demo')` 안에서 한다(전체-JSON 저장이라 동시 쓰기가 서로를 덮는다).
- **지우기**: `X-Owner` 헤더(브라우저 localStorage 에 만든 임의 id)가 같고 **30분 안**일 때만.
  헤더는 위조할 수 있으므로 진짜 잠금이 아니라 실수 방지 장치다. 연수에서 이 점을 그대로 설명한다.
- **실시간이 아니다**: Redis 전체-JSON 이라 구독이 없다. 화면이 7초마다 다시 불러온다(`POLL_MS`).
- **달력 그리기**: 42칸 고정이 아니라 그 달을 덮는 만큼(35 또는 42)만 그린다. 고정하면 통째로 빈 줄이 하나 생긴다.

---

## 프로젝트 개요

- **이름**: AIroom (한글명 "백암이 — 아이들을 위한 교무실")
- **소속**: 백암초등학교 (교직원 18명 — 본교 13명 + 수정분교 5명, `defaults/staff.json`)
- **배포**: GitHub → Vercel 자동 배포 (`https://a-iroom.vercel.app/`)
- **브랜치 (2026-07-20)**: `main` 생성됨. 단, Vercel production과 GitHub Pages 소스는 아직 `claude/school-admin-portal-APgza`를 바라봄 (토큰에 repo 설정 권한이 없어 전환 못 함 — 사용자가 웹에서 GitHub 기본 브랜치·Pages 소스·Vercel Production Branch를 main으로 바꿀 때까지 **두 브랜치에 같이 푸시**할 것: `git push origin HEAD:main HEAD:claude/school-admin-portal-APgza`). 전환 완료 후 이 항목 삭제.
- **기반 스택**: Express + Upstash Redis + 단일 `index.html` SPA (434KB) + 공유 접근 코드 인증
- **데이터 저장**: Redis(서버리스용) + 로컬 개발 시 `data/` 디렉토리 파일

### ⚠️ 메인 SPA는 두 곳에 있고 둘 다 수정해야 함

**`index.html`(루트, ~464KB)와 `public/index.html`(~673KB)은 별도 파일이지만 둘 다 메인 SPA**임. Production(`a-iroom.vercel.app`)은 `public/index.html`을 서빙함 (Express의 `app.use(express.static('public'))`가 루트 `/`보다 먼저 매치하기 때문). 새 탭/기능을 루트 `index.html`에만 추가하면 **production 화면에는 안 보임**.

**규칙**: SPA 변경 시 **반드시 두 파일 모두 수정**. 두 파일은 구조가 비슷하지만 다름 (`public/`이 더 크고 `pick()` fallback, `tdistDocs`, mobile auto-scroll 등 추가 코드를 가짐). DEFAULT_TABS·상태변수·Promise.all·switchPage·toggleAdmin·page HTML·CSS·함수 — 모두 양쪽 동일 적용. 비슷한 사고가 반복되어 추가됨. 이전 커밋도 같은 패턴 (`e44e056 fix(news): public/index.html에도 동일 수정 적용`).

마찬가지로 `defaults/*.json` 신규 파일은 `defaults-posting/*.json`에도 같이 만들어야 함 (데모 모드 `/posting`용). `server.js` `DATA_ROUTES`, `ARRAY_COLLECTIONS`, `POSTING_DATA` 세 곳에 등록 누락 주의.

### 핵심 파일 구조
```
AIroom/
├── server.js              # Express 서버 (인증 + CRUD + 파일 export)
├── index.html             # 메인 SPA (루트, ~464KB) — public/index.html과 동기화 필요!
├── public/
│   ├── index.html         # ★ Production이 실제로 서빙하는 SPA (~673KB)
│   └── ...                # 독립 페이지 (sign, doc, admin, vibecoding, bap)
├── defaults/              # 초기 데이터 JSON들 (staff, schedules, tabs, ...)
├── defaults-posting/      # /posting 데모용 익명화 사본 (defaults/와 같은 파일 구조 유지)
├── lib/                   # ★ 서버 사이드 모듈 (신규 추가)
│   ├── hwpx.js            # HWPX 문서 생성 엔진 (근무지외연수허가원)
│   ├── xlsx-export.js     # 관리자용 엑셀 export (색 포함)
│   └── docx-permit.js     # DOCX 폴백 (MS Word용)
├── templates/             # ★ HWPX 템플릿 (신규)
│   └── permit-template.hwpx
└── package.json           # 의존성: express, redis, jszip, exceljs, docx
```

### 새 데이터 컬렉션 추가할 때 (체크리스트)
1. `defaults/<name>.json` 생성
2. `defaults-posting/<name>.json` 생성 (익명/빈 데이터)
3. `server.js` **네 곳** 모두에 등록 — 하나라도 빠지면 production에서 묵묵히 실패:
   - `KV_KEYS` (line ~334) — **누락 시 PATCH가 success 반환하지만 Redis에 안 쓰여 데이터 사라짐** (Vercel은 파일도 안 씀). 이 버그를 한 번 겪었음, 절대 빠뜨리지 말 것.
   - `DATA_ROUTES` (line ~425) — GET/POST 자동 등록
   - `ARRAY_COLLECTIONS` (line ~507) — PATCH/DELETE per-item 라우트
   - `POSTING_DATA` (line ~1896) — /posting 데모 모드
4. 프런트는 두 SPA 파일(`index.html` + `public/index.html`) 모두에 동일 적용

---

## 진행 중인 기능: 겨울방학 근무 현황 자동화

### 목표
1. 교직원이 웹 UI에서 방학 기간 중 매일의 근무 상태(근무/연가/출장/41조연수 등)를 드롭다운으로 선택
2. 자동으로 HWPX(한글) 또는 DOCX(Word)로 "근무지 외 연수 허가원" 생성·다운로드
3. 관리자는 전체 현황을 **색 포함된 엑셀**로 받음

### 확정된 설계 결정
- **UI 위치**: 메인 `index.html` SPA에 **새 탭 추가** (독립 페이지 아님)
- **관리자 기능**: 기존 `관리 버튼(body.admin-mode)` 토글 패턴 재사용 → "방학 세팅하기" 버튼. **기존 entries 전부 삭제되므로 강한 경고 후 실행**
- **본인 식별**: 이름 입력 → `staff.json`과 매칭 → LocalStorage 캐시. 다른 PC에서도 같은 이름 입력하면 Redis에서 복구 가능 (이름 = 복구 키, 비밀번호 없음)
- **공휴일**: `date.nager.at/api/v3/PublicHolidays/{year}/KR` 프록시 (키 불필요)
- **반반 입력**: 칸마다 오전/오후 드롭다운 두 개. 저장 값은 하루 한 문자열 — 전일은 '근무' 등 그대로, 반반은 '오전{A}/오후{B}'(41조연수는 '41조'로 축약, 예전 '오전근무/오후41조'와 같은 형식이라 호환). 함수 `wsSplit`/`wsJoin`/`wsSetHalf`(public/index.html). 오전을 바꾸면 오후가 오전과 같았을 때 같이 바뀜, '-'는 그날 삭제
- **드롭다운 값**: 근무 / 출장 / 출장연수 / 41조연수 / 연가 / 기타 / 재택근무 / 병가 / 장기재직휴가 / 국외여행(41조) / 공가 / 특별휴가 (오전·오후 각각) / 토·일·공휴일(자동). 재택근무(보라 #7B4FB5, 2026-12-15 교감 요청)는 허가원 합계표에 칸이 없어 '기타'에 함께 집계. 병가·장기재직휴가도 '기타'에 집계, 국외여행(41조)는 41조연수에 집계하고 기간표에서는 41조연수와 줄을 나눔(2026-12-23). 공가(하늘보라)·특별휴가(연두)도 '기타'에 집계(2026-12-28), 반반은 특별휴가를 '특휴'로 줄임. 허가원 달력에는 '장기재직'·'국외(41조)', 반반은 '장기'·'국외'로 줄여 표시
- **명단(2026-12-15~)**: 방학근무 탭·엑셀·허가원은 `wsRoster()` = `clAllStaff()`(staff 18 + checklist-extra-staff 15, 33명 전 교직원). 탭 안 관리자 명단 편집기는 여전히 staff.json만 다룸(확장 명단은 확인대장에서). 확장 명단 사람의 허가원 직위는 정규화하지 않고 그대로(행정실장 등). 2026-12-15 일회성 정리(`runRosterMigration`, Redis 표시 `migration:ws-roster-2026-12-15`, 백업 `backup:checklist-extra-staff:2026-12-15`·`backup:winter-schedule:2026-12-15`): Redis 원본 직접 읽기, 일시 실패(Redis·잠금)면 쓰기만 503 후 다음 요청에서 재시도(GET 은 막지 않음 — `pick()` 이 GET 실패 시 브라우저 사본을 POST 함), 형식·동명이인·id 충돌은 표시에 `skipped: 이유`를 남기고 명단 그대로, 저장은 Lua CAS(잠금 토큰+원문 비교), 로컬 파일 모드는 안 돎. 동명이인이면 방학근무·확인대장·순찰·연수 챙김이 본인 선택 거부. 윤광호 제외·이수병(id `s20261215lsb`, 순번 22) 추가·박혜선 행정계장

### 집계·한 장 맞추기 (lib/hwpx.js)
- 값 정규화 `normalizeDayValue`: 오전·오후가 같은 반반('오전41조/오후41조' 등)은 종일 값으로 취급, 집계·기간표·달력 공통. 조회는 hasOwn('toString' 같은 값에 안전)
- `summarize`: 근무·출장 + 41조 조합은 순서 무관 '근무/41조' 칸 1일, 그 밖의 반반은 각 0.5일
- 41조 기간표(`buildFortyOnePeriods`): 종일 41조 연속 구간 + 반나절 41조를 `M.D(오전)`·`M.D(오후)` 0.5일 행으로 날짜순. 근무·출장+41조 섞인 날은 근무/41조 칸이라 넣지 않음 → 기간표 계 = 합계표 41조연수 (2026-12-14 사용자 결정)
- HWPX 한 장 맞추기: 달력 6주 초과 시 1단계(상태행 1800·위아래 여백 10mm), 41조 기간 7줄 초과까지면 2단계(1450·8mm). 실측: 10주 + 기간 11줄까지 1쪽, 12줄부터 2쪽
- DOCX·HTML은 행 수 기반 3단계 밀도(표 9pt 이상)

### 서명 허가원
- 흐름: '✍️ 허가원 받기 (서명)' → 서명 창(`wsSignModal`) → 서명 부분만 잘라 PNG → 먼저 내 행 저장(`wsFlushSave`) → `POST /api/winter-schedule/permit/:staffId` `{format, signature}` → HTML(새 창, (인) 위 서명)과 HWPX(다운로드) 동시 발급. 서명은 서버에 저장 안 함
- 서버 검증 `isValidSignaturePng`(PNG 머리·IHDR·청크 끝까지·IEND·IDAT 압축 풀림·300KB·2000px, 문자열 아니면 400). 허가원 기간표·합계는 항상 days에서 계산 — 저장된 entry.summary·fortyOnePeriods 덮어쓰기는 서버가 넘기지 않음
- 브라우저 기억: 기본 꺼짐, localStorage `airoom_ws_signature` = {staffId, png}, 본인 것만 복원. 지우기·모든 메뉴의 이름 변경(`airoom_ws_staffId` 지우는 곳 전부)·`clearLocalSession`·발급 중 401 때 삭제
- 형식은 hwpx·docx·html만(그 밖은 400). PNG 압축 해제는 가로세로 기준 상한(압축 폭탄 방지)
- 저장 예약은 예약한 사람 id로 보냄(이름을 바꿔도 남의 행에 저장 안 됨), `wsFlushSave`는 기다리는 사이 새로 고친 칸까지 반복 저장. 함께 만드는 문서의 이름 변경·지우기도 `CODOCS_HOST.setIdentity/clearIdentity`로 서명·메모리 신원 정리, 세션 종료 시 `wsMyStaffId` 비움
- 발급은 서명한 staffId를 고정하고, 저장(PATCH, 직렬화·실패 시 재시도)을 기다리는 사이 이름이 바뀌면 취소
- HWPX 서명: `BinData/sign1.png` + content.hpf item(isEmbeded, md5 hashkey) + `hp:pic`(글 앞으로, flowWithText=1, vertAlign=CENTER, horzOffset은 서명 줄 글자 폭 어림으로 '(인)' 중심). 같은 방식이 `lib/recruitment/hwpx.js`에 있음. DOCX에는 서명 없음

### 테스트·렌더 확인
- `node --test tests/winter-half.test.js` (npm test 에 안 들어감)
- 렌더 확인: `_check/opus-hwp-render.py <폴더>` (한글 COM → PDF/PNG, _check 는 gitignore)

### 데이터 스키마 (Redis `winter-schedule`)
```json
{
  "config": {
    "startDate": "2026-01-05",
    "endDate": "2026-02-13",
    "holidays": [{"date":"2026-01-01","name":"신정"}],
    "setAt": "ISO timestamp"
  },
  "entries": {
    "s3": {
      "staffId": "s3",
      "name": "권준구",
      "school": "백암초등학교",
      "days": { "2026-01-05": "41조연수", "2026-01-06": "근무", ... },
      "fortyOnePeriods": [ // optional override (없으면 days에서 자동 계산)
        { "range": "1.5 ~ 1.9", "days": 5, "content": "...", "place": "자택", "note": "010-..." }
      ],
      "workPeriods": [...],
      "summary": {...}, // optional
      "updatedAt": "..."
    }
  }
}
```

### 신규 서버 라우트 (`server.js`)
- `GET  /api/winter-schedule` — 전체 데이터
- `POST /api/winter-schedule` — 전체 덮어쓰기 (기존 DATA_ROUTES 자동 등록)
- `PATCH /api/winter-schedule/entries/:staffId` — 개별 교직원 항목 저장
- `POST /api/winter-schedule/setup` — **관리자** 방학 기간 세팅 (entries 전부 삭제함!)
- `GET  /api/winter-schedule/holidays?year=N` — date.nager.at 프록시
- `GET  /api/winter-schedule/permit/:staffId` — **기본 DOCX** 다운로드. `?format=hwpx`로 HWPX 옵션
- `GET  /api/winter-schedule/xlsx` — **관리자** 전체 현황 엑셀 다운로드

---

## 완료 상태

### ✅ Phase 0 — HWPX 템플릿 구조 분석
- 메인 기간표: `<hp:tbl rowCnt="14" colCnt="5">`, 14행 중 41조데이터(7) + 근무데이터(3) + 헤더2 + 소계2 구성
- 합계 테이블: `<hp:tbl rowCnt="2" colCnt="9">`, 9개 카테고리 count
- 색 팔레트는 `<hh:borderFill>`의 `<hc:winBrush faceColor="#HEX" hatchStyle="HORIZONTAL?"/>`로 인코딩

### ✅ Phase 1 — HWPX 생성 엔진 (`lib/hwpx.js`)
- `generatePermit(data)` — 허가원 HWPX Buffer 반환
- `buildPeriods(days, status)` — 날짜 객체 → 연속 구간 배열 (timezone 안전, UTC 파싱)
- `summarize(days)` — 9개 카테고리 집계
- `substituteHwpx(buf, replacements, xmlTransform)` — 저수준 zip-level 치환

### ✅ 2026-07-08 — 허가원에 반응형 달력(근무상황일람표) 추가
- 새 템플릿 `templates/permit-calendar-template.hwpx` (조성균 교감 수기 편집본 기반).
  구조: 41조 기간표(4×5, 내용/장소/비고 포함) + **근무상황일람표 달력(9×7)** + 합계표(2×9) + 서명(2×1).
  구 템플릿(permit-template.hwpx)과 `fillMainTable`은 레거시로 남겨둠 (근무 기간표는 달력으로 대체됨).
- `buildCalendarWeeks(days, config)` — 방학 기간에 맞춰 주 수가 변하는 반응형 달력 데이터.
  범위 = (시작일-1)=방학식 ~ (종료일+1)=개학식, 일~토 주 단위. 주말 빈칸, 평일 공휴일 '휴일',
  방학식/개학식은 평일일 때만 라벨. 상태 표기: '41조연수'→'제41조', '오전근무/오후41조'→'근무/41조'.
- `fillCalendarTable` — 주 단위 행 복제 (첫 주/중간 주/마지막 주 테두리 스타일 각각 다른 행 템플릿 사용, rowAddr 재번호).
  셀 name도 원본 규칙(날짜행 aN/상태행 bN, N=주*7+열+1)으로 재부여, 글자색 charPr도 원본 규칙대로
  명시 지정 (평일 공휴일 날짜 36 빨강/'휴일' 37, 방학식·개학식 32/34 파랑, 평일 일반 20/21).
- `fill41Table` — 41조 기간표 재구성. 연수내용/장소/비고 칸은 **비워 두고 한글에서 직접 입력**
  (웹 입력 UI는 만들었다가 사용자 요청으로 제거함. entry.fortyOnePeriods override에 content 등이 있으면 채움).
- **ZIP 컨테이너도 한글 재현**: JSZip generateAsync 대신 자체 `buildHwpxZip` 사용 —
  한글이 기록하는 값(madeby 11/23, need 2.0, deflate flag 0x0004, 타임스탬프 1980-01-01 고정,
  extattr 0x81800020, 원본 엔트리 순서)을 그대로 기록. **"문서 보안 설정 낮음에서만 열림" 이슈 대응**:
  생성물이 원본 수기본과 deflate 스트림 바이트를 제외하고 완전 동일해지도록 함.
- 검증: `node _check/test-calendar-permit.js` — 조성균 샘플(파일 b)과 내부 파일 전체 바이트 동일 확인.

### ✅ Phase 2 — Redis 스키마 + API 라우트
- `defaults/winter-schedule.json` 초기값
- server.js에 라우트 7개 추가

### ✅ Phase 4 — 엑셀 export (`lib/xlsx-export.js`)
- `exceljs` 기반
- 셀 배경색 + 반일 혼합은 `pattern: 'lightUp'` 줄무늬
- 주말/공휴일 자동 회색 처리

### ✅ Phase 3 — index.html 탭 UI (**기본 완성, 실사용 검증 필요**)
- DEFAULT_TABS[13]에 `winter-schedule` 탭 등록
- 본인 이름 입력(LocalStorage) → 해당 행만 편집 가능, 다른 교직원은 색으로 표시만
- 드롭다운 8종 상태 (근무/출장/출장연수/41조/연가/기타/오전근무·오후41조/빈칸)
- 주말/공휴일 자동 회색 + 편집 불가
- 800ms 디바운스 자동 저장 (PATCH 엔드포인트)
- 허가원 출력 **3종**: DOCX / HWPX / HTML (인쇄 미리보기)
- 관리자 버튼: "방학 세팅하기" (공휴일 API 자동 조회 + 기존 entries 삭제 경고) + "전체 엑셀"

### 주요 함수 (index.html 내)
- `renderWinterSchedule()` — 그리드 전체 다시 그림
- `wsSetCell(iso, value)` — 셀 변경 → 디바운스 저장
- `wsDownloadPermit(format)` — docx/hwpx/html 선택
- `wsSetupVacation()` — 관리자, 방학 세팅
- `wsSaveIdentity()` / `wsChangeName()` — 본인 식별
- `WS_STATUSES` 배열 — 드롭다운/색 정의

### ⏳ Phase 5 — 배포 검증 + 후속 작업 (남은 것)
- [ ] Vercel Preview 배포 후 실제 로그인하여 탭 동작 확인
- [ ] "방학 세팅하기"로 기간 세팅 → 다른 교직원 계정(또는 새 브라우저)에서 본인 이름 입력 → 색 선택 → 저장됨 확인
- [ ] 허가원 3종 다운로드 각각 동작 확인 (한글/Word/크롬 브라우저 열기)
- [ ] 관리자 전체 엑셀 다운로드 확인
- [ ] 행 추가 대량 케이스 (8+5) 한글에서 실제 열림 확인 (로컬 test-output-v2.hwpx로는 확인됨)
- [ ] UI 세부 다듬기: 연수내용/장소/비고 입력 필드 (현재 API 스키마엔 있지만 UI 미노출), 모바일 대응, ~~반일 혼합 UX 개선~~ (해결: 오전/오후 드롭다운)
- [ ] 권한 제한 실제 검증: "이름 입력"만으로 다른 교직원 데이터 덮어쓰기 가능한 문제 (접근 코드가 공유라 현재 의도된 설계)

---

## ⚠️ 결정적인 기술 함정 (반드시 읽기)

### HWPX 생성 시 주의사항 (실제로 겪은 버그들)

1. **mimetype은 STORED 압축** (Compression 0, 비압축) 필수. JSZip의 `generateAsync({compression:'DEFLATE'})`가 모든 파일에 적용되므로 명시적으로 오버라이드:
   ```js
   zip.file('mimetype', content, { compression: 'STORE' });
   ```

2. **원본에서 STORED였던 파일은 그대로 유지**해야 한글 viewer가 안 깨짐. `version.xml`, `Preview/PrvImage.png`가 해당:
   ```js
   const STORED_FILES = new Set(['mimetype', 'version.xml', 'Preview/PrvImage.png']);
   ```

3. **디렉토리 엔트리 (`Contents/`, `Preview/`) 금지**. JSZip이 `zip.file()` 호출 시 parent 폴더를 자동 생성하므로:
   ```js
   zip.file(name, content, { createFolders: false });
   // 그리고 generate 직전에
   for (const n of Object.keys(zip.files)) if (zip.files[n].dir) zip.remove(n);
   ```

4. **테이블 재구성 시 preamble 보존 필수**. `<hp:tbl>` 바로 안쪽의 `<hp:sz>`, `<hp:pos>`, `<hp:outMargin>`, `<hp:inMargin>`을 날리면 **한글 레이아웃 엔진이 무한루프** (CPU 100%) 상태가 됨. `splitTableParts()`가 이 preamble을 보존.

5. **행 복제 시 `rowAddr` 재번호 필수**. 같은 row 템플릿을 복제하면 모든 셀이 동일한 `<hp:cellAddr rowAddr="1"/>`를 가져서 충돌. `setRowAddr(xml, newIdx)`로 갱신.

6. **네임스페이스 후처리(`fix_namespaces.py`)는 불필요**. 우리는 기존 템플릿의 텍스트만 치환하므로 `ns0:` 같은 자동 프리픽스가 생기지 않음.

7. **셀 텍스트 변경 시 lineseg 정규화 필수** (한글 2024 "문서가 손상되었거나 변조되었을 가능성 →
   문서 보안 설정 낮음 필요" 경고의 원인). 템플릿에 두 줄로 렌더된 셀은 `<hp:linesegarray>`에
   lineseg가 2개 캐시되어 있는데, 텍스트를 바꾸거나 비우면서 lineseg를 그대로 두면 본문과 줄 배치
   정보가 어긋나 변조로 판정됨. `setTcText`가 텍스트가 실제로 달라질 때 lineseg 1개로 정규화함.
   진단 방법: `_check/hwp-check.ps1 -Path <파일>` — 한글을 실제로 띄워 차단 여부 자동 판정
   (창 제목이 "빈 문서"면 차단, 파일명이면 정상). 이 스크립트로 이분탐색해서 원인 잡았음.

### DOCX 생성 시 주의사항
- `docx` 라이브러리에서 표 열 너비는 **twip 절대값 사용**, 퍼센트 사용하면 너무 좁게 렌더됨
- A4 세로 여백 20mm 기준 본문폭 = **9639 twip** (170mm)

### 행 추가/제거 (현재 구현 상태)
- `lib/hwpx.js::fillMainTable` 이 동적 행 복제 구현
- 41조 템플릿 = `rows[1]`, 근무 템플릿 = `rows[10]`, 소계 템플릿 = `rows[8]`, `rows[13]`
- `rowAddr` 재번호 + `rowCnt` 갱신
- **검증 중**: 사용자가 8행+5행 스트레스 테스트로 열어봐야 확정 (최종 메시지 시점에 테스트 중이었음)

---

## 테스트 방법 (로컬)

```bash
cd AIroom
npm install
node test-permit.js       # HWPX 생성 테스트 → test-output-v2.hwpx
node test-xlsx.js         # 엑셀 생성 테스트 → test-schedule.xlsx
node test-docx.js         # DOCX 생성 테스트 → test-permit-v2.docx
node test-roundtrip.js    # 수정 없이 재압축 (zip baseline)
node test-minimal.js      # 이름만 치환 (최소 수정)
```

테스트 파일들은 `.gitignore`에 등록되어 있어 커밋 안 됨. Windows에서 파일 열어둔 상태로 재생성하면 `EBUSY`.

---

## 기존 AIroom 구조 (탐색 중 파악한 것)

### 탭 시스템
- `DEFAULT_TABS` 배열 (line 1673 근처) + `tabsConfig` (서버 동기화)
- 각 탭: `{id, title, icon, type:'builtin'|'custom', order, sections}`
- 커스텀 탭 ID: `'tab_' + Date.now()`
- 빌트인 탭은 `<div class="page" id="page-{tabId}">` 정적 HTML
- 페이지 전환: `switchPage(tabId, button)` (line 1993)

### 인증
- `requireAuth` / `requireAdmin` 미들웨어
- 세션 토큰 → `localStorage.airoom_auth_token`
- 접근코드 기본값 `1234` (user), `admin1234` (admin)
- 실패 시 브루트포스 방어 (`lib/login-guard.js`, 2026-10-15): 같은 기기(`X-Device-Id`, 브라우저 localStorage `baekam_device_id`) 10회 또는 같은 IP 합계 30회 실패 → 24시간 금지. 본관·채용·관리자 포털·급식 관리자·메일 로그인이 Redis 장부 하나를 공유(카피본 경로 포함). 성공하면 그 기기 실패 수만큼 IP 장부에서 빼 줌(교내 공인 IP 공유 대비). 관리자 포털 「🔒 로그인 잠금」에서 즉시 해제. 새 로그인 화면을 만들면 요청 헤더에 기기 ID 를 붙이고 라우트에 `loginLockGate`·`loginFailed`·`loginSucceeded` 를 쓸 것.

### API 호출 패턴 (프론트)
```js
async function api(method, endpoint, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['X-Auth-Token'] = authToken;
    const r = await fetch(endpoint, { method, headers, body: body ? JSON.stringify(body) : null });
    return r.json();
}
```

### `admin-mode` 패턴
- `toggleAdmin()` (line 2648) — body에 `admin-mode` class 추가/제거
- CSS로 `.admin-mode .add-section-btn { display: block; }` 같은 셀렉터로 UI 토글

---

## 다음 세션에서 바로 시작하기

1. 이 CLAUDE.md 먼저 읽기
2. Vercel Preview URL(자동 생성됨) 또는 프로덕션에 머지 후 `https://a-iroom.vercel.app/` 접속
3. 로그인 → "방학근무" 탭 클릭
4. 관리 모드 켜서 "방학 세팅하기" 실행 → 기간/공휴일 설정
5. 일반 사용자 역할로 본인 이름 입력 → 드롭다운 색 선택 → 자동 저장 확인
6. 허가원 3종 다운로드 테스트 (DOCX: Word에서 열림, HWPX: 한글에서 열림, HTML: 브라우저 새 창)
7. 문제 있으면 CLAUDE.md의 "⚠️ 결정적인 기술 함정" 참고 (이미 해결한 버그들)

### 우선순위 높은 개선
- 연수내용/연수장소/비고(연락처) 입력 UI 추가 (API 스키마엔 이미 있음)
- 허가원 다운로드 전 summary 미리보기 모달
- 대량 기간 (>15개) 시 HWPX 렌더 테스트

---

## 세션 히스토리 요약

1. 기획 단계: 기술 스택 확정 (Vercel 제약 → jszip/exceljs 순수 JS, Python/Java 스킬 불가)
2. Phase 0: HWPX 템플릿 분석, 색 팔레트 식별, 4개 테이블 구조 파악
3. Phase 1: `lib/hwpx.js` 구현. 수많은 버그 수정 (timezone, mimetype, STORED 파일, directory entries, preamble 보존)
4. Phase 2: API 라우트 추가
5. Phase 4: `lib/xlsx-export.js` — 한 번에 성공
6. 폴백: `lib/docx-permit.js` DOCX 생성 (한글에서 HWPX 안 열릴 때 대안)
7. 현재: HWPX 행 추가 검증 중, UI는 아직 착수 전


---

## 교구 대여소 (/rental) — 2026-08-27 초안

- **무엇**: 소규모 학교끼리 교구를 나눠 쓰는 독립 페이지. 메인 SPA에는 **링크 탭**(`type:'link'`)만 두고 클릭 시 이동.
- **설계문**: `RENTAL_DESIGN.md` (상태기계·대기열·API·함정 전부 여기)
- **디자인 토큰**: 레포 루트 `DESIGN.md` (Apple). UI 작업 전 반드시 읽을 것.
- **파일**: `lib/rental.js` (라우트+락+상태기계) / `public/rental.html` (단일 파일 SPA) / `defaults/rental-*.json`
- **인증 없음(완전 개방)**. 잠그려면 RENTAL_DESIGN.md §4.2 참고.
- **함정 3가지만 기억**: ① 쓰기는 전부 `withLock` (Redis 전체-JSON 저장이라 동시 승인 시 유실) ② `return_requested`는 재고 아님 ③ 사진은 `rental-photo:{id}` 별도 키(items 배열에 넣으면 저장 전체가 실패)
