import { apiClient, NETWORK_ERROR_MESSAGE } from "../api";

describe("[VER-02] ApiClient unreachable server handling", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("turns a network failure into the Indonesian message", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(apiClient.get("/api/v1/orders")).rejects.toMatchObject({
      status: 0,
      message: NETWORK_ERROR_MESSAGE,
      errorCode: "NETWORK_ERROR",
      errors: [],
    });
  });

  it("turns a non-JSON body (proxy 'Internal Server Error') into the same message", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.reject(new SyntaxError("Unexpected token 'I'")),
    });

    await expect(apiClient.get("/api/v1/orders")).rejects.toMatchObject({
      status: 500,
      message: NETWORK_ERROR_MESSAGE,
      errorCode: "INVALID_RESPONSE",
    });
  });

  it("keeps the backend JSON error shape { status, ...data }", async () => {
    const body = {
      success: false,
      message: "Validasi gagal",
      errorCode: "VALIDATION_ERROR",
      errors: [{ field: "nik", constraint: "nik wajib" }],
    };
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve(body),
    });

    await expect(apiClient.get("/api/v1/orders")).rejects.toEqual({ status: 400, ...body });
  });
});
