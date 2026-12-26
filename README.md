# Elomara - المنظومة الذكية لإدارة العمارات السكنية 🏢✨

> تطبيق متكامل وحديث لإدارة العمارات السكنية، الخزينة، تحصيل الاشتراكات، المصروفات، وبلاغات الصيانة مع استوديو ذكاء اصطناعي مدمج لدعم اتحادات الشاغلين وإدارات العقارات.

![Elomara Preview](https://raw.githubusercontent.com/emadmedo19/Elomara/main/public/pwa-512x512.png)

---

## 🌟 المميزات الرئيسية

- 🏢 **إدارة الوحدات والسكان**: تسجيل الشقق، أسماء الملاك والمستأجرين، وأرقام التواصل مع فلاتر سريعة للمتأخرات.
- 💰 **الخزينة والتحصيل المالي**: تسجيل ومتابعة سداد الاشتراكات الشهرية، الرصيد الفعلي، وتفاصيل المتبقي والمتأخر.
- 🧾 **توثيق المصروفات وإيصالات الصيانة**: أرشفة فواتير الصيانة الدورية والمصاعد والحراسة مع تصنيفات تفصيلية.
- 📄 **تصدير كشوف الحساب والإيصالات (PDF)**: كشف حساب مالي تفصيلي بضغطة زر مع إمكانية المشاركة المباشرة عبر واتساب.
- 🤖 **استوديو الذكاء الاصطناعي (Gemini AI Studio)**:
  - توليد إعلانات وتنبيهات مصورة وملفتة لسكان العمارة (مواعيد الصيانة، مواعيد النظافة، تنبيهات الهدوء).
  - صياغة خطابات وإشعارات رسمية لاتحاد الشاغلين باللغة العربية بأسلوب راقٍ.
- 💬 **المساعد الذكي (AI Assistant)**: استشارات فورية للإجابة عن استفسارات الميزانية، قانون اتحاد الشاغلين المصري، والحلول الإدارية.
- 📱 **تطبيق ويب تقدمي (PWA) + تطبيق أندرويد**: قابل للتثبيت السريع على الهواتف الذكية (Android و iOS) وسطح المكتب للعمل دون متصفح، مع دعم Capacitor.

---

## 🛠️ التقنيات المستخدمة (Tech Stack)

- **Frontend**: [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/)
- **Build Tool**: [Vite 8](https://vitejs.dev/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Icons & Animation**: [Lucide React](https://lucide.dev/), [Motion](https://motion.dev/)
- **AI Engine**: [@google/genai](https://www.npmjs.com/package/@google/genai) (Google Gemini)
- **Backend / Auth / DB**: [Neon](https://neon.tech/) (Postgres، Neon Auth، Data API وFunctions) + Express.js (خادم التطوير المحلي)
- **Mobile**: Capacitor 8 (Android)
- **PWA**: [vite-plugin-pwa](https://vite-pwa-org.netlify.app/)

---

## 🚀 التشغيل المحلي (Getting Started)

### 1. المتطلبات الأساسية
- تثبيت [Node.js](https://nodejs.org/) (إصدار 22.12 أو أحدث؛ تستخدم CI إصدار Node.js 22).
- مفتاح API من [Google AI Studio](https://aistudio.google.com/) لتفعيل مزايا الذكاء الاصطناعي (اختياري للتشغيل الأساسي، مطلوب للمساعد واستوديو الصور).
- بيئة Neon مُعدّة للمصادقة (Neon Auth)، وقاعدة بيانات Postgres مع Data API وخدمات Functions. التطبيق الحالي يعتمد على Neon فقط؛ لا يلزم إنشاء مشروع Supabase.

### 2. تثبيت الحزم
```bash
npm install
```

### 3. إعداد المتغيرات البيئية
قم بنسخ ملف `.env.example` إلى `.env`:
```bash
cp .env.example .env
```
ثم قم بتعبئة القيم بحسب [`.env.example`](.env.example):
```env
# مفتاح اختياري لمزايا الذكاء الاصطناعي على الخادم المحلي
GEMINI_API_KEY=""

# رابط HTTPS العام لخدمات Neon Functions في البيئة المراد استخدامها
VITE_NEON_FUNCTIONS_URL=""

# معرّف البناء (اختياري)
VITE_BUILD_ID=""
```
- أدخل رابط Neon Functions الصحيح لاختبار الخدمات التي تعتمد عليها، ومنها تسجيل الدخول عبر Google.
- يستخدم `src/lib/neon.ts` روابط Neon Auth وData API الافتراضية للمشروع، ويمكن تخصيصهما لبيئة الاختبار عبر `VITE_NEON_AUTH_URL` و`VITE_NEON_DATA_API_URL` (روابط عامة فقط).
- يظل `VITE_NEON_CANDIDATE` و`VITE_OTA_BASE_URL` ضمن ملف المثال لأغراض إعدادات البناء؛ لا تحتاج لتفعيلهما للتشغيل المحلي المعتاد. Neon هو المزود الوحيد بغض النظر عن قيمة `VITE_NEON_CANDIDATE`.
- لا تضع مفاتيح قاعدة البيانات أو مفاتيح API السرية في أي متغير يبدأ بـ `VITE_`؛ تلك المتغيرات تُضمّن في ملفات الواجهة. لا تستخدم بيانات الإنتاج في الاختبارات.

### 4. بدء تشغيل خادم التطوير
```bash
npm run dev
```
افتح المتصفح على: `http://localhost:3000`.

يمكن استخدام المتصفح لمراجعة الواجهة، لكن تسجيل الدخول الحقيقي يعتمد على إضافة `CapacitorNeon` الأصلية، لذلك يُختبر على تطبيق أندرويد مُعدّ للبيئة المناسبة، وليس من المتصفح وحده.

### 5. البناء للإنتاج (Production Build)
```bash
npm run build
```

---

## 📁 هيكلية المشروع

```text
├── public/                 # الأيقونات والأصول وملف PWA
├── src/
│   ├── components/         # مكونات واجهة المستخدم (الخزينة، التقارير، السكان، استوديو AI، الشات)
│   ├── context/            # React Contexts
│   ├── data/               # البيانات الأولية التجريبية
│   ├── hooks/              # Custom Hooks
│   ├── lib/                # عميل Neon وإعدادات المصادقة وData API
│   ├── services/           # خدمات AI والمحاسبة والتخزين
│   ├── types.ts            # تعريفات TypeScript ونماذج البيانات
│   ├── App.tsx             # المكون الرئيسي
│   ├── main.tsx            # نقطة البداية
│   └── index.css           # تنسيقات Tailwind CSS والخطوط العربية
├── android/                # مشروع Capacitor Android
├── neon/                   # migrations وخدمات Neon وأدوات التشغيل
├── supabase/               # ملفات تاريخية فقط، لا تُستخدم في التشغيل الحالي
├── server.ts               # خادم Express وEndpoints الذكاء الاصطناعي
├── vite.config.ts          # إعدادات Vite والـ PWA
├── package.json
└── README.md
```

---

## 📄 الترخيص (License)
هذا المشروع متاح تحت رخصة MIT. يمكنك استخدامه وتطويره بحرية.

## أسلوب العمل على المستودع

الشغل والتعديلات والـ commits والـ push مباشرة على `main` فقط، بدون إنشاء فروع إضافية أو اشتراط Pull Requests. قبل البدء راجع حالة الملفات وحدّث `main` باستخدام `git pull --ff-only origin main`، واحفظ أي شغل موجود. ممنوع عمل force push على `main`.

التعليمات الكاملة في [AGENTS.md](AGENTS.md). النشر على Google Play يتم من `main` فقط عند طلب إصدار صريح؛ تحديثات OTA القديمة مجمّدة. راجع [المرجع التاريخي لـ Supabase](supabase/HISTORICAL.md) لمعرفة سبب الاحتفاظ بملفاته.
