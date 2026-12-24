# Проверка карты по квадратам

`scripts/audit.py list` выводит квадраты по 200 м, `scripts/audit.py F31` рисует снимок и модель рядом.

По каждому квадрату один файл `cells/<КВАДРАТ>.json`:

```
{"cell": "F31", "checked": "2026-12-24", "buildings_seen": 64, "ok": 58,
 "findings": [{"type": "missing|extra|wrong_place|wrong_size|wrong_shape|wrong_angle|wrong_roof_colour|split_or_merge|fence|road|tree|water|other",
               "lat": 46.09486, "lon": 29.70909, "x": -996.2, "z": 571.1,
               "ring": [[x, z], ...],        // для зданий: правильный контур в местных метрах, если его видно
               "note": "что не так", "confidence": "high|medium|low"}]}
```

`sources.json`: найденные источники данных, что в них есть и можно ли их использовать.
