import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { bookingWindowDates, formatHostDate } from "../src/lib/datetime.js";
import { HOST_SECRET, HOST_TIMEZONE } from "./env.js";

async function createEventType(request: APIRequestContext, title: string) {
  const response = await request.post("/api/event-types", {
    headers: { Authorization: `Bearer ${HOST_SECRET}` },
    data: {
      title,
      description: "Проверка записи в браузере",
      durationMinutes: 30,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
}

/**
 * Books the first free slot of tomorrow (host timezone): tomorrow always has
 * slots, because the e2e server is configured with all-week working hours.
 */
async function bookFirstSlotOfTomorrow(
  page: Page,
  guest: { name: string; email: string; note?: string },
) {
  const tomorrow = bookingWindowDates(HOST_TIMEZONE)[1];
  if (!tomorrow) {
    throw new Error("Booking window does not contain tomorrow");
  }
  const tomorrowLabel = formatHostDate(tomorrow);

  await page.getByRole("button", { name: tomorrowLabel, exact: true }).click();

  // The day heading renders only once tomorrow's slots are loaded, so
  // scoping the slot buttons to its section avoids picking a stale slot of
  // the previously selected day.
  const daySection = page
    .getByRole("heading", { level: 3, name: tomorrowLabel })
    .locator("..");
  await daySection
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
    .first()
    .click();

  await page.getByLabel("Имя").fill(guest.name);
  await page.getByLabel("Email").fill(guest.email);
  if (guest.note) {
    await page.getByLabel("Заметка").fill(guest.note);
  }
  await page.getByRole("button", { name: "Подтвердить бронирование" }).click();
}

test.describe("подтверждение бронирования в браузере", () => {
  test("основной: заметка видна в подтверждении", async ({ page, request }) => {
    const note = "Обсудить план релиза";
    await createEventType(request, `E2E звонок с заметкой ${Date.now()}`);

    await page.goto("/");
    await page.getByRole("link", { name: "E2E звонок с заметкой" }).click();

    await bookFirstSlotOfTomorrow(page, {
      name: "Иван Петров",
      email: "ivan@example.com",
      note,
    });

    await expect(
      page.getByRole("heading", { name: "Вы записаны!" }),
    ).toBeVisible();
    const details = page.locator("dl");
    await expect(details.getByText("Заметка", { exact: true })).toBeVisible();
    await expect(details.getByText(note, { exact: true })).toBeVisible();
    await expect(
      details.getByText("Иван Петров", { exact: true }),
    ).toBeVisible();
    await expect(
      details.getByText("ivan@example.com", { exact: true }),
    ).toBeVisible();
  });

  test("соседний: без заметки пустого пункта в подтверждении нет", async ({
    page,
    request,
  }) => {
    await createEventType(request, `E2E звонок без заметки ${Date.now()}`);

    await page.goto("/");
    await page.getByRole("link", { name: "E2E звонок без заметки" }).click();

    await bookFirstSlotOfTomorrow(page, {
      name: "Анна Сидорова",
      email: "anna@example.com",
    });

    await expect(
      page.getByRole("heading", { name: "Вы записаны!" }),
    ).toBeVisible();
    const details = page.locator("dl");
    await expect(
      details.getByText("Анна Сидорова", { exact: true }),
    ).toBeVisible();
    await expect(
      details.getByText("anna@example.com", { exact: true }),
    ).toBeVisible();
    await expect(details.getByText("Заметка", { exact: true })).toHaveCount(0);
  });
});
