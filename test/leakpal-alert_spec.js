"use strict";

const assert = require("node:assert");
const helper = require("node-red-node-test-helper");
const nock = require("nock");
const leakpalNode = require("../leakpal-alert.js");

helper.init(require.resolve("node-red"));

const TOKEN = "0123456789abcdef0123456789abcdef";
const HOOK_URL = "https://mcp.leakpal.com/hook/" + TOKEN;

function flow(nodeProps) {
    return [
        Object.assign(
            {
                id: "n1",
                type: "leakpal-alert",
                name: "test leakpal",
                source: "Default source",
                hazard: "water",
                wires: [["n2"]]
            },
            nodeProps || {}
        ),
        { id: "n2", type: "helper" }
    ];
}

const CREDS = { n1: { hookUrl: HOOK_URL } };

// Collect the first node.error raised by n1 and hand it to a callback.
function onNodeError(n1, cb) {
    n1.on("call:error", function (call) {
        cb(call.args ? call.args[0] : call);
    });
}

describe("leakpal-alert node", function () {
    before(function () {
        nock.disableNetConnect();
    });

    after(function () {
        nock.enableNetConnect();
    });

    afterEach(function () {
        nock.cleanAll();
        return helper.unload();
    });

    it("loads with config", function (done) {
        helper.load(leakpalNode, flow(), CREDS, function () {
            try {
                const n1 = helper.getNode("n1");
                assert.ok(n1, "node should load");
                assert.strictEqual(n1.name, "test leakpal");
                assert.strictEqual(n1.defaultSource, "Default source");
                assert.strictEqual(n1.defaultHazard, "water");
                assert.strictEqual(n1.credentials.hookUrl, HOOK_URL);
                done();
            } catch (err) {
                done(err);
            }
        });
    });

    it("sends the configured defaults and passes the response through", function (done) {
        let sentBody = null;
        nock("https://mcp.leakpal.com")
            .post("/hook/" + TOKEN, function (body) {
                sentBody = body;
                return true;
            })
            .reply(200, { ok: true, merged: false });

        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            const n2 = helper.getNode("n2");
            n2.on("input", function (msg) {
                try {
                    assert.deepStrictEqual(sentBody, {
                        source: "Default source",
                        hazard: "water"
                    });
                    assert.deepStrictEqual(msg.payload, { ok: true, merged: false });
                    assert.strictEqual(msg.topic, "keepme", "msg should pass through");
                    done();
                } catch (err) {
                    done(err);
                }
            });
            n1.receive({ payload: {}, topic: "keepme" });
        });
    });

    it("lets msg.payload.source and msg.payload.hazard override the defaults", function (done) {
        let sentBody = null;
        nock("https://mcp.leakpal.com")
            .post("/hook/" + TOKEN, function (body) {
                sentBody = body;
                return true;
            })
            .reply(200, { ok: true });

        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            const n2 = helper.getNode("n2");
            n2.on("input", function () {
                try {
                    assert.deepStrictEqual(sentBody, {
                        source: "Garage freeze sensor",
                        hazard: "freeze"
                    });
                    done();
                } catch (err) {
                    done(err);
                }
            });
            n1.receive({
                payload: { source: "Garage freeze sensor", hazard: "freeze" }
            });
        });
    });

    it("truncates source to 80 characters", function (done) {
        const longSource = "x".repeat(200);
        let sentBody = null;
        nock("https://mcp.leakpal.com")
            .post("/hook/" + TOKEN, function (body) {
                sentBody = body;
                return true;
            })
            .reply(200, { ok: true });

        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            const n2 = helper.getNode("n2");
            n2.on("input", function () {
                try {
                    assert.strictEqual(sentBody.source.length, 80);
                    assert.strictEqual(sentBody.source, "x".repeat(80));
                    done();
                } catch (err) {
                    done(err);
                }
            });
            n1.receive({ payload: { source: longSource } });
        });
    });

    it("rejects a hook URL on the wrong host without sending anything", function (done) {
        helper.load(leakpalNode, flow(), {
            n1: { hookUrl: "https://evil.example.com/hook/" + TOKEN }
        }, function () {
            const n1 = helper.getNode("n1");
            onNodeError(n1, function (err) {
                try {
                    assert.match(String(err.message || err), /hook URL/i);
                    assert.strictEqual(nock.pendingMocks().length, 0);
                    done();
                } catch (e) {
                    done(e);
                }
            });
            n1.receive({ payload: {} });
        });
    });

    it("rejects a hook URL with a bad token", function (done) {
        helper.load(leakpalNode, flow(), {
            n1: { hookUrl: "https://mcp.leakpal.com/hook/NOT-A-REAL-TOKEN" }
        }, function () {
            const n1 = helper.getNode("n1");
            onNodeError(n1, function (err) {
                try {
                    assert.match(String(err.message || err), /hook URL/i);
                    done();
                } catch (e) {
                    done(e);
                }
            });
            n1.receive({ payload: {} });
        });
    });

    it("rejects a token followed by extra path segments", function (done) {
        helper.load(leakpalNode, flow(), {
            n1: { hookUrl: HOOK_URL + "/../other" }
        }, function () {
            const n1 = helper.getNode("n1");
            onNodeError(n1, function (err) {
                try {
                    assert.match(String(err.message || err), /hook URL/i);
                    done();
                } catch (e) {
                    done(e);
                }
            });
            n1.receive({ payload: {} });
        });
    });

    it("errors on an invalid hazard without sending anything", function (done) {
        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            onNodeError(n1, function (err) {
                try {
                    assert.match(String(err.message || err), /hazard/i);
                    done();
                } catch (e) {
                    done(e);
                }
            });
            n1.receive({ payload: { hazard: "lava" } });
        });
    });

    it("treats a non-2xx response as an error (catch nodes work)", function (done) {
        nock("https://mcp.leakpal.com")
            .post("/hook/" + TOKEN)
            .reply(500, "boom");

        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            const n2 = helper.getNode("n2");
            let forwarded = false;
            n2.on("input", function () {
                forwarded = true;
            });
            onNodeError(n1, function (err) {
                try {
                    assert.match(String(err.message || err), /HTTP 500/);
                    assert.strictEqual(forwarded, false, "msg must not be forwarded on failure");
                    done();
                } catch (e) {
                    done(e);
                }
            });
            n1.receive({ payload: {} });
        });
    });

    it("treats a network error as an error", function (done) {
        nock("https://mcp.leakpal.com")
            .post("/hook/" + TOKEN)
            .replyWithError("connection reset");

        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            onNodeError(n1, function (err) {
                try {
                    assert.ok(err, "an error should be raised");
                    done();
                } catch (e) {
                    done(e);
                }
            });
            n1.receive({ payload: {} });
        });
    });

    it("sets a green status on success", function (done) {
        nock("https://mcp.leakpal.com")
            .post("/hook/" + TOKEN)
            .reply(200, { ok: true });

        helper.load(leakpalNode, flow(), CREDS, function () {
            const n1 = helper.getNode("n1");
            n1.on("call:status", function (call) {
                const status = call.args ? call.args[0] : call;
                if (status && status.fill === "green") {
                    try {
                        assert.strictEqual(status.shape, "dot");
                        assert.match(status.text, /sent/);
                        done();
                    } catch (e) {
                        done(e);
                    }
                }
            });
            n1.receive({ payload: {} });
        });
    });
});
