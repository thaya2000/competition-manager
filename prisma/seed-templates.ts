/* Default certificate templates: A4 landscape, ivory, double gold border.
 * Placeholders per README 15.3. Fonts (CM Cormorant Garamond, CM Noto Serif Tamil, as named in src/lib/pdf/fonts.css) must be
 * loaded by the print page via @font-face from /public/fonts. */

export const certificateCss = `
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
.cert {
  position: relative; width: 297mm; height: 210mm; overflow: hidden;
  background: #fbf7ec; color: #2b2a4c;
  font-family: "CM Cormorant Garamond", "CM Noto Serif Tamil", Georgia, serif;
  page-break-after: always;
}
.cert .bg { position: absolute; inset: 0; background-size: cover; background-position: center; }
.cert .frame-outer { position: absolute; inset: 9mm; border: 1.6mm solid #b8932f; }
.cert .frame-inner { position: absolute; inset: 14mm; border: 0.5mm solid #c9a94a; }
.cert .corner { position: absolute; width: 16mm; height: 16mm; border: 0.5mm solid #b8932f; transform: rotate(45deg); background: #fbf7ec; }
.cert .corner::after { content: ""; position: absolute; inset: 3mm; background: #b8932f; }
.cert .c1 { top: 4.5mm; left: 4.5mm; } .cert .c2 { top: 4.5mm; right: 4.5mm; }
.cert .c3 { bottom: 4.5mm; left: 4.5mm; } .cert .c4 { bottom: 4.5mm; right: 4.5mm; }
.cert .content {
  position: absolute; inset: 20mm 26mm 18mm; display: flex; flex-direction: column; align-items: center; text-align: center;
}
.cert .logo { width: 24mm; height: 24mm; background-size: contain; background-repeat: no-repeat; background-position: center; margin-bottom: 2mm; }
.cert .org { font-size: 13pt; letter-spacing: 0.28em; text-transform: uppercase; color: #8a6d1d; }
.cert .title { font-size: 40pt; font-weight: 600; line-height: 1.1; margin: 4mm 0 2mm; color: #2b2a4c; }
.cert .divider { width: 70mm; height: 0.6mm; background: linear-gradient(90deg, transparent, #b8932f, transparent); margin: 1mm 0 5mm; }
.cert .lead { font-size: 15pt; font-style: italic; color: #5b5a78; }
.cert .name { font-size: 38pt; font-weight: 700; color: #232064; margin: 3mm 0 1mm; line-height: 1.2; border-bottom: 0.4mm solid #c9a94a; padding: 0 12mm 1mm; }
.cert .school { font-size: 13pt; color: #5b5a78; margin-bottom: 4mm; }
.cert .body { font-size: 16pt; line-height: 1.5; max-width: 205mm; }
.cert .body strong { color: #232064; font-weight: 700; }
.cert .place { color: #8a6d1d; }
.cert .foot { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: space-between; align-items: flex-end; }
.cert .sig { width: 62mm; text-align: center; font-size: 11pt; color: #5b5a78; }
.cert .sig .line { border-top: 0.35mm solid #2b2a4c; margin-bottom: 1.5mm; }
.cert .date { font-size: 12pt; color: #5b5a78; }
.cert .verify { display: flex; align-items: center; gap: 3mm; font-size: 8.5pt; color: #6b6a86; text-align: right; }
.cert .verify img { width: 20mm; height: 20mm; }
.cert[lang="ta"] { font-family: "CM Noto Serif Tamil", "CM Cormorant Garamond", serif; }
.cert[lang="ta"] .title { font-size: 32pt; line-height: 1.3; }
.cert[lang="ta"] .name { font-size: 30pt; line-height: 1.4; }
.cert[lang="ta"] .body { font-size: 14.5pt; line-height: 1.7; }
.cert[lang="ta"] .org { letter-spacing: 0.05em; }
`;

function html(opts: {
  lang: "en" | "ta";
  title: string;
  lead: string;
  name: string;
  body: string;
  chair: string;
  secretary: string;
  dateLabel: string;
  serialLabel: string;
}) {
  return `<div class="cert" lang="${opts.lang}">
  <div class="bg" style="background-image:url('{{backgroundUrl}}')"></div>
  <div class="frame-outer"></div><div class="frame-inner"></div>
  <div class="corner c1"></div><div class="corner c2"></div><div class="corner c3"></div><div class="corner c4"></div>
  <div class="content">
    <div class="logo" style="background-image:url('{{logoUrl}}')"></div>
    <div class="org">{{edition.name}}</div>
    <div class="title">${opts.title}</div>
    <div class="divider"></div>
    <div class="lead">${opts.lead}</div>
    <div class="name">${opts.name}</div>
    <div class="school">{{participant.school}} &middot; {{participant.grade}} &middot; {{participant.indexNumber}}</div>
    <div class="body">${opts.body}</div>
    <div class="foot">
      <div class="sig"><div class="line"></div>${opts.chair}<div class="date">${opts.dateLabel}: {{date}}</div></div>
      <div class="sig"><div class="line"></div>${opts.secretary}</div>
      <div class="verify"><div>${opts.serialLabel}<br><strong>{{serial}}</strong><br>{{verifyUrl}}</div><img src="{{qrDataUrl}}" alt=""></div>
    </div>
  </div>
</div>`;
}

export const certificateTemplates: { kind: "WINNER" | "PARTICIPATION"; locale: "en" | "ta"; name: string; html: string; css: string }[] = [
  {
    kind: "WINNER", locale: "en", name: "Winner certificate (English)", css: certificateCss,
    html: html({
      lang: "en", title: "Certificate of Achievement", lead: "This certificate is proudly presented to",
      name: "{{participant.fullName}}",
      body: `for securing <strong class="place">{{placeOrdinal}} place</strong> in the <strong>{{competition.name}}</strong> competition,<br>{{category.name}} category, at the {{edition.name}}.`,
      chair: "Chairperson", secretary: "Secretary", dateLabel: "Date", serialLabel: "Certificate No.",
    }),
  },
  {
    kind: "PARTICIPATION", locale: "en", name: "Participation certificate (English)", css: certificateCss,
    html: html({
      lang: "en", title: "Certificate of Participation", lead: "This is to certify that",
      name: "{{participant.fullName}}",
      body: `participated in the <strong>{{competition.name}}</strong> competition,<br>{{category.name}} category, at the {{edition.name}}, and is commended for their effort and spirit.`,
      chair: "Chairperson", secretary: "Secretary", dateLabel: "Date", serialLabel: "Certificate No.",
    }),
  },
  {
    kind: "WINNER", locale: "ta", name: "Winner certificate (Tamil)", css: certificateCss,
    html: html({
      lang: "ta", title: "சாதனைச் சான்றிதழ்", lead: "இச்சான்றிதழ் பெருமையுடன் வழங்கப்படுவது",
      name: "{{participant.fullNameTa}}",
      body: `{{edition.name}} நிகழ்வில் {{category.name}} பிரிவு <strong>{{competition.name}}</strong> போட்டியில்<br><strong class="place">{{placeOrdinal}}</strong> இடம் பெற்றமைக்காக.`,
      chair: "தலைவர்", secretary: "செயலாளர்", dateLabel: "திகதி", serialLabel: "சான்றிதழ் இல.",
    }),
  },
  {
    kind: "PARTICIPATION", locale: "ta", name: "Participation certificate (Tamil)", css: certificateCss,
    html: html({
      lang: "ta", title: "பங்குபற்றல் சான்றிதழ்", lead: "இதன் மூலம் உறுதிப்படுத்தப்படுவது",
      name: "{{participant.fullNameTa}}",
      body: `{{edition.name}} நிகழ்வில் {{category.name}} பிரிவு <strong>{{competition.name}}</strong> போட்டியில் பங்குபற்றியமைக்காகப் பாராட்டுகிறோம்.`,
      chair: "தலைவர்", secretary: "செயலாளர்", dateLabel: "திகதி", serialLabel: "சான்றிதழ் இல.",
    }),
  },
];
