/*
  Sign in with Frontier: the embeddable button.

  One file, no dependencies, no build step. Drop it on a page and it renders a
  quiet outlined button that starts the authorization code flow with PKCE.

    <div data-frontier-signin
         data-client-id="your-client-id"
         data-redirect-uri="https://example.com/auth/frontier"></div>
    <script src="https://frontier-for-all.vercel.app/frontier-button.js"></script>

  On your callback page:

    <script src="https://frontier-for-all.vercel.app/frontier-button.js"></script>
    <script>
      Frontier.completeSignIn({ clientId: "your-client-id" }).then(function (tokens) {
        // tokens.access_token is a Frontier token, not a provider key.
      });
    </script>

  A note on where the token goes. This file hands the token to your code and
  stores nothing by itself. If you have a backend, send the authorization code
  there and exchange it server side. That keeps the refresh token out of the
  browser entirely, which is the safer arrangement.
*/

(function (global) {
  "use strict";

  var SCRIPT = document.currentScript;
  var DEFAULT_ORIGIN = SCRIPT
    ? new URL(SCRIPT.src, window.location.href).origin
    : window.location.origin;

  var VERIFIER_KEY = "frontier.pkce.verifier";
  var STATE_KEY = "frontier.pkce.state";

  function randomString(bytes) {
    var buffer = new Uint8Array(bytes);
    crypto.getRandomValues(buffer);
    return base64url(buffer);
  }

  function base64url(bytes) {
    var binary = "";
    for (var i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function challengeFor(verifier) {
    var encoded = new TextEncoder().encode(verifier);
    return crypto.subtle.digest("SHA-256", encoded).then(function (digest) {
      return base64url(new Uint8Array(digest));
    });
  }

  function required(value, name) {
    if (!value) throw new Error("Frontier: " + name + " is required.");
    return value;
  }

  /** Send the person to Frontier to approve this app. */
  function signIn(options) {
    options = options || {};
    var origin = options.frontierOrigin || DEFAULT_ORIGIN;
    var clientId = required(options.clientId, "clientId");
    var redirectUri = required(
      options.redirectUri || window.location.origin + window.location.pathname,
      "redirectUri"
    );

    var verifier = randomString(64);
    var state = randomString(16);

    return challengeFor(verifier).then(function (challenge) {
      sessionStorage.setItem(VERIFIER_KEY, verifier);
      sessionStorage.setItem(STATE_KEY, state);

      var url = new URL("/authorize", origin);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("state", state);
      if (options.scope) url.searchParams.set("scope", options.scope);

      window.location.assign(url.toString());
    });
  }

  /** Call this on your callback page. Resolves with the token response. */
  function completeSignIn(options) {
    options = options || {};
    var origin = options.frontierOrigin || DEFAULT_ORIGIN;
    var clientId = required(options.clientId, "clientId");

    var params = new URLSearchParams(window.location.search);
    var error = params.get("error");
    if (error) {
      return Promise.reject(
        new Error("Frontier returned " + error + ": " + (params.get("error_description") || ""))
      );
    }

    var code = params.get("code");
    if (!code) return Promise.resolve(null);

    var expectedState = sessionStorage.getItem(STATE_KEY);
    if (expectedState && params.get("state") !== expectedState) {
      return Promise.reject(new Error("Frontier: state did not match. Sign in again."));
    }

    var verifier = sessionStorage.getItem(VERIFIER_KEY);
    if (!verifier) {
      return Promise.reject(
        new Error("Frontier: no PKCE verifier in this browser. Start the sign in again.")
      );
    }

    var body = new URLSearchParams();
    body.set("grant_type", "authorization_code");
    body.set("code", code);
    body.set("code_verifier", verifier);
    body.set("client_id", clientId);
    body.set(
      "redirect_uri",
      options.redirectUri || window.location.origin + window.location.pathname
    );

    return fetch(new URL("/token", origin).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    })
      .then(function (response) {
        return response.json().then(function (payload) {
          if (!response.ok) {
            throw new Error(
              "Frontier: " + (payload.error_description || payload.error || "token exchange failed")
            );
          }
          return payload;
        });
      })
      .then(function (tokens) {
        sessionStorage.removeItem(VERIFIER_KEY);
        sessionStorage.removeItem(STATE_KEY);
        if (options.cleanUrl !== false) {
          var clean = window.location.origin + window.location.pathname;
          window.history.replaceState({}, document.title, clean);
        }
        return tokens;
      });
  }

  var MARK =
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" ' +
    'style="width:1.05em;height:1.05em;flex:none">' +
    '<circle cx="12" cy="12.5" r="5" stroke="currentColor" stroke-width="1.25"></circle>' +
    '<path d="M1.5 15.5h21" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"></path>' +
    "</svg>";

  /*
    Inline styles rather than a stylesheet, so the button cannot be broken by a
    partner's CSS reset and cannot leak styles into their page. Deliberately
    plain: an outline, a small mark, one line of text. It should look like it
    belongs on a quiet site.
  */
  function styleButton(button) {
    var style = button.style;
    style.display = "inline-flex";
    style.alignItems = "center";
    style.gap = "0.55em";
    style.font = "inherit";
    style.fontSize = "0.95em";
    style.lineHeight = "1.4";
    style.padding = "0.62em 1.3em";
    style.borderRadius = "2px";
    style.border = "1px solid currentColor";
    style.background = "transparent";
    style.color = "inherit";
    style.opacity = "0.85";
    style.cursor = "pointer";
    style.transition = "opacity 0.35s ease";

    button.addEventListener("mouseenter", function () {
      style.opacity = "1";
    });
    button.addEventListener("mouseleave", function () {
      style.opacity = "0.85";
    });
  }

  function createButton(options) {
    var button = document.createElement("button");
    button.type = "button";
    button.innerHTML = MARK + "<span></span>";
    button.lastChild.textContent = (options && options.label) || "Sign in with Frontier";
    styleButton(button);

    button.addEventListener("click", function () {
      signIn(options).catch(function (error) {
        console.error(error);
      });
    });

    return button;
  }

  function mountAll() {
    var nodes = document.querySelectorAll("[data-frontier-signin]");
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (node.getAttribute("data-frontier-mounted") === "true") continue;
      node.setAttribute("data-frontier-mounted", "true");
      node.appendChild(
        createButton({
          clientId: node.getAttribute("data-client-id"),
          redirectUri: node.getAttribute("data-redirect-uri"),
          scope: node.getAttribute("data-scope"),
          label: node.getAttribute("data-label"),
          frontierOrigin: node.getAttribute("data-frontier-origin") || DEFAULT_ORIGIN,
        })
      );
    }
  }

  global.Frontier = {
    origin: DEFAULT_ORIGIN,
    signIn: signIn,
    completeSignIn: completeSignIn,
    createButton: createButton,
    mountAll: mountAll,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAll);
  } else {
    mountAll();
  }
})(window);
