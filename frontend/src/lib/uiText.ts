export function readableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const safe = raw.replace(/(api-key=)[^&\s"'<>]+/gi, "$1[скрыт]");
  const messages: [RegExp, string][] = [
    [/429|rate limit/i, "Слишком много запросов к RPC. Подождите и обновите данные."],
    [/user rejected|rejected the request|declined/i, "Вы отклонили запрос в кошельке."],
    [/user position does not exist/i, "У вас ещё нет позиции пользователя. Сначала внесите токены."],
    [/set valid minimum output/i, "Укажите корректные минимальные суммы для закрытия позиции."],
    [/insufficient.*balance/i, "Недостаточно средств для операции."],
    [/invalid amount/i, "Укажите корректную сумму."],
    [/slippage|TooLittleOutputReceived/i, "Цена изменилась. Пересчитайте операцию."],
  ];
  const friendly = messages.find(([pattern]) => pattern.test(safe))?.[1];
  return friendly ? friendly + " (" + safe + ")" : "Ошибка: " + safe;
}
