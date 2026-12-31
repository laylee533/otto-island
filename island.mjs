export const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Otto Island</title>
  <link rel="stylesheet" href="panel.css">
</head>
<body>
  <section id="island" hidden>
    <header>
      <div id="grip"><i></i><i></i><i></i></div>
      <button id="summary" aria-expanded="false" aria-controls="list">
        <span id="caption"><span id="headline"></span><span id="preview"></span><progress id="summaryPlan" hidden></progress></span>
        <span id="count"></span><span id="chevron"></span>
      </button>
    </header>
    <div id="drawer"><div id="list" inert></div></div>
    <div id="error" role="alert" hidden></div>
  </section>
  <template id="card">
    <button class="row">
      <span class="line"><span class="agent" hidden><img alt="" draggable="false" hidden><span></span></span><i class="dot"></i><span class="title"></span><span class="badge"></span></span>
      <span class="desc"></span>
      <span class="plan" hidden><span class="step"></span><progress></progress><span class="ratio"></span></span>
      <span class="meta"><span class="sub"></span><time></time><span class="arrow">↗</span></span>
    </button>
  </template>
  <script type="module" src="panel.mjs"></script>
</body>
</html>`;
