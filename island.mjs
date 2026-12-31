export const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Otto Island</title>
  <link rel="icon" href="favicon.ico">
  <link rel="stylesheet" href="panel.css">
</head>
<body>
  <section id="island" hidden>
    <header>
      <div id="grip"><i></i><i></i><i></i></div>
      <button id="summary" aria-expanded="false" aria-controls="drawer">
        <span id="caption"><span id="headline"></span><span id="preview"></span><progress id="summaryPlan" hidden></progress></span>
        <span id="count"></span><span id="chevron"></span>
      </button>
    </header>
    <div id="drawer" inert>
      <div class="contents"><div id="list"></div><button id="compose"></button></div>
    </div>
    <div id="error" role="alert" hidden></div>
    <div id="editor" hidden></div>
  </section>
  <template id="card">
    <div class="row">
      <button class="navigate"></button>
      <span class="line"><span class="agent" hidden><img alt="" draggable="false" hidden><span></span></span><i class="dot"></i><span class="title"></span><span class="badge"></span></span>
      <span class="desc"></span>
      <span class="plan" hidden><span class="step"></span><progress></progress><span class="ratio"></span></span>
      <span class="meta"><span class="sub"></span><button class="reply"></button><time></time><span class="arrow">↗</span></span>
    </div>
  </template>
  <script type="module" src="panel.mjs"></script>
</body>
</html>`;

export const editorHtml = `<!doctype html>
<html><head><meta charset="utf-8"><title>Otto Island</title><link rel="stylesheet" href="editor.css"></head>
<body><main>
  <header><button id="back" hidden></button><div><h1 id="title">Otto Island</h1><p id="detail"></p></div><button id="close">×</button></header>
  <div id="content"></div>
  <footer><p role="status" id="note"></p><div id="actions"></div></footer>
</main><script type="module" src="editor.mjs"></script></body></html>`;
