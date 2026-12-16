// The sign-in page shown before the calculator. Two steps: name and email, then the emailed code.
export const GATE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Preserving and Growing Your Sale Proceeds</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  html, body { margin: 0; min-height: 100%; background: #132638; font-family: Archivo, system-ui, sans-serif; }
  .wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box; }
  .card { background: #fff; border-radius: 14px; padding: 28px; max-width: 380px; width: 100%; box-sizing: border-box; }
  h1 { font-size: 20px; font-weight: 600; color: #16283a; margin: 0 0 6px; }
  p { font-size: 14px; color: #34495e; margin: 0 0 14px; line-height: 1.4; }
  label { display: block; font-size: 14px; color: #34495e; margin: 0 0 4px; }
  input { width: 100%; padding: 10px 12px; font-size: 16px; border: 1px solid #c5d1de; border-radius: 8px; box-sizing: border-box; margin-bottom: 12px; font-family: inherit; }
  button { width: 100%; padding: 10px; border: 0; border-radius: 8px; background: #1c364f; color: #fff; font-size: 16px; cursor: pointer; font-family: inherit; }
  button:disabled { opacity: .6; cursor: default; }
  .link { background: none; color: #8a6d3b; font-size: 13px; padding: 8px 0 0; text-decoration: underline; }
  .err { display: none; color: #b42318; font-size: 14px; margin: 10px 0 0; }
  .hidden { display: none; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Preserving and Growing Your Sale Proceeds</h1>

    <form id="infoForm" novalidate>
      <p>Enter your name and email. We will send a one-time access code to your email.</p>
      <label for="name">Full name</label>
      <input id="name" name="name" type="text" autocomplete="name" required>
      <label for="email">Email</label>
      <input id="email" name="email" type="email" autocomplete="email" required>
      <button type="submit" id="infoBtn">Send access code</button>
    </form>

    <form id="codeForm" class="hidden" novalidate>
      <p>Enter the 6-digit code sent to <strong id="sentTo"></strong>. It expires in 10 minutes.</p>
      <label for="code">Access code</label>
      <input id="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123-456" required>
      <button type="submit" id="codeBtn">Continue</button>
      <button type="button" class="link" id="backBtn">Use a different email</button>
    </form>

    <p class="err" id="err"></p>
  </div>
</div>
<script>
(function () {
  var token = null;
  var infoForm = document.getElementById("infoForm");
  var codeForm = document.getElementById("codeForm");
  var err = document.getElementById("err");

  function showError(msg) { err.textContent = msg; err.style.display = msg ? "block" : "none"; }

  function post(url, data) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || "Something went wrong. Please try again.");
        return d;
      });
    });
  }

  infoForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = document.getElementById("name").value.trim();
    var email = document.getElementById("email").value.trim();
    if (!name || !email) { showError("Enter your name and email."); return; }
    var btn = document.getElementById("infoBtn");
    btn.disabled = true; showError("");
    post("/api/request-code", { name: name, email: email }).then(function (d) {
      token = d.token;
      document.getElementById("sentTo").textContent = email;
      infoForm.classList.add("hidden");
      codeForm.classList.remove("hidden");
      document.getElementById("code").focus();
    }).catch(function (x) {
      showError(x.message);
    }).then(function () { btn.disabled = false; });
  });

  var verifying = false;
  function submitCode() {
    var code = document.getElementById("code").value.trim();
    if (!code || !token || verifying) return;
    verifying = true;
    var btn = document.getElementById("codeBtn");
    btn.disabled = true; showError("");
    post("/api/verify-code", { token: token, code: code }).then(function () {
      window.location.reload();
    }).catch(function (x) {
      showError(x.message);
      btn.disabled = false;
      verifying = false;
    });
  }

  codeForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!document.getElementById("code").value.trim()) { showError("Enter the code from your email."); return; }
    submitCode();
  });

  // Submit automatically once six digits are entered (the hyphen is optional).
  document.getElementById("code").addEventListener("input", function (e) {
    if (e.target.value.replace(/\D/g, "").length === 6) submitCode();
  });

  document.getElementById("backBtn").addEventListener("click", function () {
    token = null; verifying = false; showError("");
    codeForm.classList.add("hidden");
    infoForm.classList.remove("hidden");
  });
})();
</script>
</body>
</html>
`;
