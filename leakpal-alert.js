module.exports = function (RED) {
    "use strict";

    const HOOK_PREFIX = "https://mcp.leakpal.com/hook/";
    const TOKEN_RE = /^[0-9a-f]{32}$/;
    const HAZARDS = ["water", "freeze", "gas_co_smoke"];
    const SOURCE_MAX = 80;

    /**
     * Validate a LeakPal hook URL. The token is a secret, so we refuse to
     * send it anywhere except https://mcp.leakpal.com/hook/<32 hex chars>.
     * Returns the normalized URL string, or null if invalid.
     */
    function validateHookUrl(raw) {
        if (typeof raw !== "string") {
            return null;
        }
        const url = raw.trim();
        if (!url.startsWith(HOOK_PREFIX)) {
            return null;
        }
        const token = url.slice(HOOK_PREFIX.length);
        if (!TOKEN_RE.test(token)) {
            return null;
        }
        return url;
    }

    function LeakPalAlertNode(config) {
        RED.nodes.createNode(this, config);
        const node = this;

        node.defaultSource = config.source || "";
        node.defaultHazard = config.hazard || "water";

        node.on("input", function (msg, send, done) {
            // Node-RED 0.x compatibility shims
            send = send || function () { node.send.apply(node, arguments); };
            done = done || function () {};

            const fail = function (err) {
                node.error(err, msg); // routes to catch nodes
                done();
            };

            const hookUrl = validateHookUrl(
                node.credentials && node.credentials.hookUrl
            );
            if (!hookUrl) {
                node.status({ fill: "red", shape: "ring", text: "invalid hook URL" });
                fail(new Error(
                    "LeakPal hook URL must look like " + HOOK_PREFIX +
                    "<32 hex chars>. Get yours at https://leakpal.com/connect/"
                ));
                return;
            }

            // msg.payload.source / msg.payload.hazard override the node defaults
            const p = (msg.payload && typeof msg.payload === "object") ? msg.payload : {};

            let source = node.defaultSource;
            if (p.source !== undefined && p.source !== null && p.source !== "") {
                source = String(p.source);
            }
            source = String(source || "node-red").slice(0, SOURCE_MAX);

            let hazard = node.defaultHazard || "water";
            if (p.hazard !== undefined && p.hazard !== null && p.hazard !== "") {
                hazard = p.hazard;
            }
            if (HAZARDS.indexOf(hazard) === -1) {
                node.status({ fill: "red", shape: "ring", text: "invalid hazard" });
                fail(new Error(
                    "Invalid hazard \"" + hazard + "\". Must be one of: " + HAZARDS.join(", ")
                ));
                return;
            }

            node.status({ fill: "blue", shape: "dot", text: "sending " + hazard });

            fetch(hookUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ source: source, hazard: hazard })
            }).then(function (res) {
                return res.text().then(function (text) {
                    if (res.ok) {
                        let body;
                        try {
                            body = JSON.parse(text);
                        } catch (e) {
                            body = text;
                        }
                        msg.payload = body;
                        node.status({ fill: "green", shape: "dot", text: hazard + " alert sent" });
                        send(msg);
                        done();
                    } else {
                        node.status({ fill: "red", shape: "dot", text: "HTTP " + res.status });
                        fail(new Error("LeakPal hook returned HTTP " + res.status + (text ? ": " + text.slice(0, 200) : "")));
                    }
                });
            }).catch(function (err) {
                node.status({ fill: "red", shape: "dot", text: "request failed" });
                fail(err instanceof Error ? err : new Error(String(err)));
            });
        });
    }

    RED.nodes.registerType("leakpal-alert", LeakPalAlertNode, {
        credentials: {
            hookUrl: { type: "password" }
        }
    });
};
