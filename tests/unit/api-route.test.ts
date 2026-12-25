import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

import { apiRoute } from "@/server/http/route";

// Next.js hands routes a Proxy around the request, and Node 26 can't copy one
// ("Failed to parse URL from [object Request]"), so it has to be passed through.
it("passes the request to the handler without copying it", async () => {
  const request = new Proxy(new NextRequest("http://localhost/api/test"), {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const handler = vi.fn(async (received: Request) =>
    Response.json({ url: received.url }),
  );

  const response = await apiRoute("test", handler)(request, {});

  expect(handler.mock.calls[0]![0]).toBe(request);
  expect(response.status).toBe(200);
});
