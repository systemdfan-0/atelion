#!/usr/bin/env python3
"""
Train Atelier-Bilingual-v3: ultra-lightweight RU+EN neural assistant for Atelion.
Designed for smooth execution on smartphones (<16 MB RAM, 0 WASM) and PCs.

Heads trained with AdamW + cosine LR schedule in pure NumPy:
  1. Intent & Guardrail + Domain MLP (8192 -> 192 -> 64 -> 6 intents & 12 domains)
  2. Extractive Salience Neural Scorer (144 -> 48 -> 1)
  3. Contrastive Bilingual Semantic Topic Encoder (8192 -> 256)
Binary format: ATLM v1 (manifest + quantized int8/float32 tensors -> atelier-v3.bin)
"""

from __future__ import annotations

import json
import math
import re
import struct
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

RNG = np.random.default_rng(42)

INTENTS = [
    "conspect",          # 0: Structured study notes / topic breakdown
    "summary",           # 1: Concise extractive summary of note
    "idea_plan",         # 2: Turn raw idea into structured plan / report outline
    "note_qa",           # 3: Search / connect across personal notes
    "greeting",          # 4: Greeting / capabilities inquiry
    "unsupported_heavy", # 5: Full app coding / complex math / open-ended heavy chat
]

DOMAINS = [
    "cs_it",            # 0
    "math_phys",        # 1
    "bio_chem",         # 2
    "history_soc",      # 3
    "econ_law",         # 4
    "phil_lit",         # 5
    "psych_ped",        # 6
    "design_art",       # 7
    "project_startup",  # 8
    "med_health",       # 9
    "ecology_geo",      # 10
    "general",          # 11
]

FEATURE_DIM = 8192
EMBED_DIM = 256


def fnv1a_32(s: str) -> int:
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def tokenize_features(text: str) -> List[Tuple[int, float]]:
    clean = re.sub(r"\s+", " ", text.lower().strip())
    clean = re.sub(r"[^\w\sа-яёa-z0-9#+-]", " ", clean)
    words = [w for w in clean.split() if w]
    counts: Dict[int, float] = {}

    for i, w in enumerate(words):
        idx = fnv1a_32("w:" + w) % FEATURE_DIM
        counts[idx] = counts.get(idx, 0.0) + 1.4
        if len(w) >= 4:
            sidx = fnv1a_32("s:" + w[:5]) % FEATURE_DIM
            counts[sidx] = counts.get(sidx, 0.0) + 0.85
        if i + 1 < len(words):
            bidx = fnv1a_32("b:" + w + "_" + words[i + 1]) % FEATURE_DIM
            counts[bidx] = counts.get(bidx, 0.0) + 1.15

    padded = f"^{clean}$"
    for n in (3, 4):
        for i in range(max(0, len(padded) - n + 1)):
            g = padded[i : i + n]
            cidx = fnv1a_32(f"c{n}:{g}") % FEATURE_DIM
            counts[cidx] = counts.get(cidx, 0.0) + 0.42

    if not counts:
        return []
    norm = math.sqrt(sum(v * v for v in counts.values())) or 1.0
    return [(k, v / norm) for k, v in counts.items()]


def encode_batch(texts: List[str]) -> np.ndarray:
    x = np.zeros((len(texts), FEATURE_DIM), dtype=np.float32)
    for row, txt in enumerate(texts):
        for idx, val in tokenize_features(txt):
            x[row, idx] = val
    return x


def gelu(x: np.ndarray) -> np.ndarray:
    return 0.5 * x * (1.0 + np.tanh(0.7978845608 * (x + 0.044715 * (x ** 3))))


def gelu_grad(x: np.ndarray) -> np.ndarray:
    k = 0.7978845608
    inner = k * (x + 0.044715 * (x ** 3))
    t = np.tanh(inner)
    sech2 = 1.0 - t * t
    dinner = k * (1.0 + 3.0 * 0.044715 * (x ** 2))
    return 0.5 * (1.0 + t) + 0.5 * x * sech2 * dinner


def softmax(logits: np.ndarray) -> np.ndarray:
    m = np.max(logits, axis=1, keepdims=True)
    e = np.exp(logits - m)
    return e / np.sum(e, axis=1, keepdims=True)


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -25.0, 25.0)))


# Bilingual Topics Knowledge Bank (clean Unicode typography, zero raw $ markup)
# Format: (id, domain, title_ru, title_en, aliases, points_ru, points_en, concl_ru, concl_en)
TOPICS: List[Tuple[str, str, str, str, List[str], List[str], List[str], str, str]] = [
    (
        "cs_nn", "cs_it",
        "Нейронные сети и глубокое обучение", "Neural Networks and Deep Learning",
        ["нейросет", "deep learning", "neural network", "backprop", "обратное распространение", "машинное обучение", "mlp", "perceptron"],
        [
            "Искусственный нейрон вычисляет взвешенную сумму входов (z = W·x + b) и применяет нелинейную активацию (ReLU, GELU, Sigmoid).",
            "Скрытые слои извлекают иерархию признаков — от простых контуров и сочетаний до абстрактного смысла.",
            "Обучение через градиентный спуск и Backpropagation: ошибка передаётся назад для коррекции весов.",
            "Регуляризация (Dropout, Weight Decay, LayerNorm) защищает сеть от переобучения на малых данных.",
        ],
        [
            "An artificial neuron computes a weighted sum of inputs (z = W·x + b) followed by a non-linear activation (ReLU, GELU, Sigmoid).",
            "Hidden layers learn hierarchical representations — from low-level patterns to high-level semantics.",
            "Training uses gradient descent and backpropagation to propagate loss gradients back through weights.",
            "Regularization (Dropout, Weight Decay, LayerNorm) prevents overfitting on limited datasets.",
        ],
        "Качество нейросети зависит от чистоты данных, подходящей архитектуры и баланса между обобщением и сложностью.",
        "Model quality depends on clean data, well-matched architecture, and balancing generalization against capacity.",
    ),
    (
        "cs_transformers", "cs_it",
        "Трансформеры и механизм внимания (Attention)", "Transformers and Self-Attention",
        ["трансформер", "transformer", "attention", "внимани", "llm", "gpt", "токен", "self-attention"],
        [
            "Self-Attention оценивает связь каждого токена со всеми остальными через векторы Query, Key и Value.",
            "Масштабированное внимание softmax(Q·Kᵀ / √d) · V позволяет обучать модели параллельно без рекурсии.",
            "Multi-Head Attention параллельно отслеживает синтаксис, ссылки и смысловой контекст.",
            "Позиционное кодирование (RoPE, Sinusoidal) задаёт порядок элементов последовательности.",
        ],
        [
            "Self-Attention scores relationships between every token pair using Query, Key, and Value projections.",
            "Scaled dot-product attention softmax(Q·Kᵀ / √d) · V enables full parallel training without recurrence.",
            "Multi-Head Attention tracks syntax, coreference, and semantic links simultaneously across heads.",
            "Positional encoding (RoPE, Sinusoidal) preserves sequence order across tokens.",
        ],
        "Механизм внимания стал стандартом современных языковых моделей благодаря параллелизму и длинному контексту.",
        "Attention powers modern language models through training parallelism and long-range context modeling.",
    ),
    (
        "cs_algo", "cs_it",
        "Алгоритмы и структуры данных", "Algorithms and Data Structures",
        ["алгоритм", "algorithm", "структур", "data structure", "big-o", "бинарный поиск", "граф", "сортировк", "hash table"],
        [
            "Асимптотика (Big-O) оценивает рост времени и памяти при увеличении входа: O(1), O(log N), O(N), O(N log N).",
            "Базовые структуры: массив с доступом O(1), хэш-таблица для быстрого поиска и деревья/кучи за O(log N).",
            "Поиск на графах: BFS находит кратчайший путь без весов, алгоритм Дейкстры — во взвешенных графах.",
            "Динамическое программирование разбивает задачу на повторяющиеся подзадачи с сохранением промежуточных ответов.",
        ],
        [
            "Asymptotic complexity (Big-O) measures time and memory growth as input scales: O(1), O(log N), O(N), O(N log N).",
            "Core structures: arrays for O(1) indexing, hash tables for average O(1) lookup, and trees/heaps for O(log N).",
            "Graph traversal: BFS finds shortest unweighted paths; Dijkstra handles non-negative weighted edges.",
            "Dynamic programming solves overlapping subproblems once via memoization or bottom-up tables.",
        ],
        "Выбор правильной структуры данных обычно ускоряет программу сильнее локальных оптимизаций кода.",
        "Choosing the right data structure outperforms micro-optimizations by orders of magnitude.",
    ),
    (
        "cs_os", "cs_it",
        "Операционные системы, процессы и память", "Operating Systems, Processes and Memory",
        ["операционн", "operating system", "процесс", "process", "поток", "thread", "linux", "виртуальная память", "deadlock"],
        [
            "Ядро ОС управляет процессорным временем, памятью и устройствами через системные вызовы.",
            "Процесс владеет изолированной памятью, тогда как потоки внутри процесса разделяют общее пространство.",
            "Виртуальная память (MMU и таблицы страниц) изолирует программы и защищает данные.",
            "Примитивы синхронизации (мьютексы, семафоры) устраняют гонки, но требуют защиты от взаимоблокировок (deadlock).",
        ],
        [
            "The OS kernel arbitrates CPU scheduling, memory allocation, and I/O via system calls.",
            "Processes own isolated virtual address spaces, whereas threads within a process share memory.",
            "Virtual memory translation (MMU and page tables) enforces process isolation and protection.",
            "Synchronization primitives (mutexes, semaphores) prevent race conditions but must guard against deadlocks.",
        ],
        "Понимание потоков, кэшей и памяти помогает писать быстрые приложения без утечек и зависаний.",
        "Understanding threads, caches, and virtual memory is essential for responsive, crash-free software.",
    ),
    (
        "cs_db", "cs_it",
        "Базы данных, индексы и SQL", "Databases, Indexing and SQL",
        ["баз данн", "database", "sql", "postgres", "индекс", "index", "acid", "nosql", "sqlite", "транзакц"],
        [
            "Реляционные БД хранят данные в таблицах со строгими связями через первичные и внешние ключи.",
            "Свойства транзакций ACID: атомарность, согласованность, изолированность и долговечность.",
            "Индексы B-Tree ускоряют поиск с полного сканирования до O(log N), слегка замедляя запись.",
            "Нормализация убирает дублирование фактов, а денормализация ускоряет частые выборки.",
        ],
        [
            "Relational databases organize records into typed tables linked by primary and foreign keys.",
            "ACID guarantees stand for Atomicity, Consistency, Isolation, and Durability across transactions.",
            "B-Tree indexes speed up lookups from linear scans to O(log N) at a modest write overhead.",
            "Normalization eliminates update anomalies, while selective denormalization speeds up reads.",
        ],
        "Схема базы данных всегда строится от реальных сценариев чтения и требований к надёжности.",
        "Good database design follows actual read/write patterns and consistency guarantees.",
    ),
    (
        "cs_net", "cs_it",
        "Компьютерные сети, TCP/IP и HTTP", "Computer Networks, TCP/IP and HTTP",
        ["сет", "network", "tcp", "udp", "http", "dns", "протокол", "rest", "api", "tls"],
        [
            "Стек TCP/IP делит обмен данными на уровни: канальный, сетевой (IP), транспортный (TCP/UDP) и прикладной (HTTP, DNS).",
            "TCP гарантирует надёжную доставку в строгом порядке; UDP жертвует проверками ради минимальной задержки.",
            "DNS сопоставляет доменные имена IP-адресам, а TLS шифрует соединение.",
            "HTTP-методы (GET, POST, PUT, DELETE) стандартизируют взаимодействие клиентов и серверов.",
        ],
        [
            "The TCP/IP stack layers link, network (IP routing), transport (TCP/UDP), and application protocols (HTTP, DNS).",
            "TCP guarantees ordered, reliable delivery via handshakes; UDP favors low latency without guarantees.",
            "DNS resolves domain names to IP addresses while TLS encrypts transport traffic.",
            "HTTP verbs (GET, POST, PUT, DELETE) standardize stateless client-server resource exchanges.",
        ],
        "Разделение на уровни позволяет обновлять прикладные сервисы независимо от физической сети.",
        "Layered protocols let applications evolve independently of underlying physical networks.",
    ),
    (
        "cs_sec", "cs_it",
        "Информационная безопасность и криптография", "Cybersecurity and Cryptography",
        ["безопасност", "security", "криптограф", "cryptography", "шифрован", "aes", "rsa", "sha", "хэш"],
        [
            "Симметричное шифрование (AES) быстро защищает большие объёмы; асимметричное (RSA, ECC) решает обмен ключами.",
            "Криптографические хэши (SHA-256) необратимы и проверяют целостность файлов.",
            "Цифровая подпись подтверждает подлинность автора и неизменность пакета.",
            "Принцип минимальных привилегий ограничивает последствия возможного взлома.",
        ],
        [
            "Symmetric ciphers (AES) encrypt bulk data fast; asymmetric keys (RSA, ECC) solve key exchange.",
            "Cryptographic hashes (SHA-256) verify integrity without revealing original inputs.",
            "Digital signatures prove authorship and ensure packages were not tampered with.",
            "Least-privilege isolation contains blast radius when a single component is compromised.",
        ],
        "Надёжная безопасность держится на минимизации поверхности атаки и проверке целостности.",
        "Strong security relies on minimizing attack surfaces and verifying data integrity.",
    ),
    (
        "cs_git", "cs_it",
        "Git и контроль версий", "Git Version Control and CI/CD",
        ["git", "коммит", "commit", "branch", "ветк", "github", "merge", "rebase"],
        [
            "Git хранит историю проекта как граф снимков состояния (snapshots) с контрольными суммами.",
            "Ветвление (branching) изолирует разработку новых функций от стабильной ветки main.",
            "Merge фиксирует точку объединения веток, а Rebase выстраивает чистую линейную историю.",
            "CI/CD автоматически проверяет сборку и выпускает релизы при обновлении репозитория.",
        ],
        [
            "Git stores project history as a directed acyclic graph of immutable content snapshots.",
            "Feature branches isolate work in progress from the stable main branch.",
            "Merge preserves explicit branch junctions, whereas rebase replays commits linearly.",
            "CI/CD automates builds, tests, and release artifacts on every push or tag.",
        ],
        "Атомарные коммиты и понятные описания превращают историю Git в живую документацию проекта.",
        "Small, atomic commits turn Git history into dependable living documentation.",
    ),
    (
        "cs_react", "cs_it",
        "React, TypeScript и оптимизация интерфейса", "React, TypeScript and UI Performance",
        ["react", "typescript", "vite", "frontend", "hooks", "компонент", "интерфейс"],
        [
            "Декларативный подход описывает интерфейс как чистую функцию от состояния приложения.",
            "Хуки (useState, useMemo, useCallback) управляют локальным состоянием и кешируют тяжёлые вычисления.",
            "Изоляция обновлений и отказ от лишних библиотек резко снижают потребление памяти на смартфонах.",
            "Строгая типизация TypeScript отлавливает ошибки контрактов ещё на этапе сборки.",
        ],
        [
            "Declarative components express the UI as a pure projection of application state.",
            "Hooks (useState, useMemo, useCallback) manage state and memoize expensive work.",
            "Keeping bundles lean and isolating re-renders keeps mobile WebViews smooth and responsive.",
            "TypeScript catches data contract mismatches at compile time before runtime.",
        ],
        "Отзывчивость интерфейса зависит не от фреймворка, а от лёгкости бандла и дисциплины рендеринга.",
        "UI responsiveness comes from lean bundles and disciplined state boundaries.",
    ),
    (
        "math_calc", "math_phys",
        "Математический анализ: пределы, производные, интегралы", "Calculus: Limits, Derivatives and Integrals",
        ["матанализ", "calculus", "производн", "derivative", "интеграл", "integral", "предел", "limit", "тейлор"],
        [
            "Предел описывает значение, к которому стремится функция при приближении аргумента к точке.",
            "Производная показывает мгновенную скорость изменения функции и наклон касательной; в нулях ищут экстремумы.",
            "Неопределённый интеграл восстанавливает первообразную, определённый по Ньютону–Лейбницу задаёт накопленную площадь.",
            "Ряд Тейлора приближает сложную гладкую функцию простыми многочленами вблизи выбранной точки.",
        ],
        [
            "Limits formalize how a function behaves near a boundary or as variables approach infinity.",
            "Derivatives measure instantaneous rate of change and tangent slope; critical points locate extrema.",
            "Antiderivatives invert differentiation, and definite integrals compute accumulated area or change.",
            "Taylor series approximate smooth functions locally using polynomial expansions.",
        ],
        "Матанализ служит универсальным инструментом описания непрерывных изменений и оптимизации.",
        "Calculus provides the mathematical language for continuous change and optimization.",
    ),
    (
        "math_linalg", "math_phys",
        "Линейная алгебра: матрицы, векторы, собственные значения", "Linear Algebra: Vectors, Matrices and Eigenvalues",
        ["линейная алгебра", "linear algebra", "матриц", "matrix", "вектор", "vector", "собственн", "eigen", "svd"],
        [
            "Векторы задают направление и признаки в пространстве; скалярное произведение оценивает их смысловую близость.",
            "Матрица описывает линейное преобразование: поворот, сжатие, отражение или проекцию.",
            "Определитель (детерминант) показывает изменение объёма и проверяет обратимость системы.",
            "Собственные векторы сохраняют направление при действии матрицы, а SVD используется для сжатия данных.",
        ],
        [
            "Vectors represent magnitude, direction, or feature embeddings; dot products measure alignment.",
            "Matrices encode linear transformations such as rotations, scaling, and projections.",
            "Determinants measure volume scaling and test whether a linear system is invertible.",
            "Eigenvectors stay invariant in direction under a transformation, while SVD enables compression.",
        ],
        "Линейная алгебра — рабочий фундамент 3D-графики, физики и всех вычислений в нейронных сетях.",
        "Linear algebra underpins 3D graphics, physics simulations, and neural network computation.",
    ),
    (
        "math_prob", "math_phys",
        "Теория вероятностей и статистика", "Probability Theory and Statistics",
        ["вероятност", "probability", "статистик", "statistics", "байес", "bayes", "дисперси", "нормальн"],
        [
            "Теорема Байеса обновляет вероятность гипотезы после получения новых фактов.",
            "Математическое ожидание задаёт центр распределения, а дисперсия измеряет разброс значений.",
            "Нормальное распределение (Гаусса) возникает при сложении множества независимых случайных факторов.",
            "Проверка статистических гипотез помогает отличать устойчивую закономерность от случайного шума.",
        ],
        [
            "Bayes' theorem updates belief probability whenever new evidence is observed.",
            "Expected value captures the distribution center, while variance quantifies spread.",
            "Normal distributions emerge naturally when many independent random effects sum together.",
            "Hypothesis testing separates genuine signal from random sampling noise.",
        ],
        "Вероятностный подход учит принимать рациональные решения в условиях неполных данных.",
        "Probabilistic reasoning enables rigorous decisions under uncertainty.",
    ),
    (
        "phys_mech", "math_phys",
        "Классическая механика и законы сохранения", "Classical Mechanics and Conservation Laws",
        ["механик", "mechanics", "ньютон", "newton", "импульс", "momentum", "энерги", "energy", "физик", "physics"],
        [
            "Законы Ньютона связывают инерцию, ускорение (F = m·a) и равенство действия и противодействия.",
            "Закон сохранения импульса выполняется в замкнутых системах и описывает столкновения и реактивную тягу.",
            "Механическая энергия (кинетическая + потенциальная) сохраняется в отсутствие сил трения.",
            "Движение по орбите и вращение описываются моментом импульса и законом всемирного тяготения.",
        ],
        [
            "Newton's laws connect inertia, acceleration (F = m·a), and equal-and-opposite action-reaction forces.",
            "Conservation of momentum governs collisions and propulsion in closed systems.",
            "Total mechanical energy (kinetic plus potential) stays constant without dissipative friction.",
            "Orbital and rotational motion obey angular momentum conservation and inverse-square gravity.",
        ],
        "Законы сохранения позволяют находить результат без отслеживания каждой детали траектории.",
        "Conservation laws solve complex physical problems without integrating every intermediate detail.",
    ),
    (
        "phys_thermo", "math_phys",
        "Термодинамика и энтропия", "Thermodynamics and Entropy",
        ["термодинамик", "thermodynamics", "энтропи", "entropy", "теплот", "карно"],
        [
            "Первое начало — закон сохранения энергии: теплота расходуется на внутреннюю энергию и работу.",
            "Второе начало вводит энтропию как меру беспорядка: в изолированной системе она не убывает.",
            "Цикл Карно задаёт максимальный теоретический КПД тепловой машины.",
            "Статистическая физика объясняет температуру через среднюю кинетическую энергию частиц.",
        ],
        [
            "The first law states energy conservation across heat, work, and internal energy.",
            "The second law defines entropy as disorder, which never decreases in an isolated system.",
            "The Carnot cycle sets the upper efficiency limit between hot and cold reservoirs.",
            "Statistical mechanics bridges macroscopic temperature with average molecular kinetic energy.",
        ],
        "Термодинамика определяет фундаментальные границы преобразования энергии в природе и технике.",
        "Thermodynamics establishes fundamental bounds on energy conversion across physics and engineering.",
    ),
    (
        "phys_quantum", "math_phys",
        "Квантовая механика", "Quantum Mechanics",
        ["квантов", "quantum", "фотон", "photon", "шредингер", "гейзенберг", "суперпозиц"],
        [
            "Энергия излучения передаётся дискретными порциями — квантами (E = h·f).",
            "Волновая функция ψ задаёт амплитуду вероятности обнаружения частицы в пространстве.",
            "Принцип неопределённости Гейзенберга ограничивает одновременную точность координаты и импульса.",
            "Суперпозиция и запутанность лежат в основе лазеров, транзисторов и квантовых вычислений.",
        ],
        [
            "Electromagnetic energy is quantized into discrete packets called photons (E = h·f).",
            "The wavefunction ψ encodes probability amplitudes governed by Schrödinger's equation.",
            "Heisenberg's uncertainty principle bounds simultaneous knowledge of position and momentum.",
            "Superposition and entanglement underpin semiconductors, lasers, and quantum computing.",
        ],
        "Квантовая физика описывает микромир вероятностно и объясняет природу химических связей.",
        "Quantum physics describes microscopic reality statistically and explains chemical bonding.",
    ),
    (
        "bio_cell", "bio_chem",
        "Клетка: строение и органоиды", "Cell Biology and Organelles",
        ["клетк", "cell", "митохондр", "mitochondria", "рибосом", "мембран", "атф", "atp"],
        [
            "Мембрана из двойного слоя липидов контролирует избирательный транспорт веществ.",
            "Ядро хранит ДНК и запускает транскрипцию; рибосомы собирают белки по матричной РНК.",
            "Митохондрии синтезируют универсальное топливо клетки — молекулы АТФ.",
            "Аппарат Гольджи и ЭПС модифицируют, сортируют и доставляют синтезированные молекулы.",
        ],
        [
            "The phospholipid bilayer membrane selectively regulates transport into and out of the cell.",
            "The nucleus stores DNA and coordinates transcription while ribosomes translate mRNA into proteins.",
            "Mitochondria generate cellular energy currency (ATP) via aerobic respiration.",
            "The ER and Golgi apparatus fold, modify, and route proteins to their destinations.",
        ],
        "Клетка — автономная живая система, где структура органоидов подчинена обмену веществ и энергии.",
        "Cells operate as self-contained factories coupling membrane transport with ATP energy flow.",
    ),
    (
        "bio_gen", "bio_chem",
        "Генетика, ДНК, РНК и синтез белка", "Genetics, DNA, RNA and Protein Synthesis",
        ["днк", "dna", "рнк", "rna", "генетик", "genetics", "ген", "хромосом", "мендел"],
        [
            "Двойная спираль ДНК кодирует наследственную информацию парами нуклеотидов (A-T, G-C).",
            "Центральная догма биологии: репликация ДНК → транскрипция в иРНК → трансляция в белок.",
            "Законы Менделя объясняют расщепление доминантных и рецессивных признаков.",
            "Мутации и рекомбинация создают изменчивость, необходимую для адаптации видов.",
        ],
        [
            "DNA stores hereditary instructions along complementary base pairs (A-T, G-C).",
            "The central dogma flows from DNA replication to RNA transcription to protein translation.",
            "Mendelian laws explain segregation and independent assortment of traits.",
            "Mutations and genetic recombination generate variation for natural selection.",
        ],
        "Универсальность генетического кода подтверждает единое происхождение всей жизни на Земле.",
        "The universality of the genetic code reflects the shared evolutionary origin of all life.",
    ),
    (
        "bio_photo", "bio_chem",
        "Фотосинтез и обмен энергии", "Photosynthesis",
        ["фотосинтез", "photosynthesis", "хлорофилл", "хлоропласт", "кальвин", "глюкоз"],
        [
            "Световая фаза в тилакоидах использует энергию света для расщепления воды, синтеза АТФ и выделения O₂.",
            "Темновая фаза (цикл Кальвина) связывает углекислый газ CO₂ в органические сахара.",
            "Пигмент хлорофилл поглощает красную и синюю части спектра, отражая зелёный цвет.",
            "Фотосинтез обеспечивает биосферу первичной органикой и свободным кислородом.",
        ],
        [
            "Light-dependent reactions in thylakoids split water, release O₂, and produce ATP and NADPH.",
            "The Calvin cycle fixes atmospheric CO₂ into glucose inside the chloroplast stroma.",
            "Chlorophyll absorbs blue and red wavelengths while reflecting green light.",
            "Photosynthesis sustains Earth's food webs and oxygen-rich atmosphere.",
        ],
        "Фотосинтез превращает энергию солнечного света в химические связи органических молекул.",
        "Photosynthesis converts solar photons into stable chemical energy for ecosystems.",
    ),
    (
        "chem_bond", "bio_chem",
        "Химические связи и периодический закон", "Chemical Bonding and Periodic Law",
        ["хими", "chemistry", "валентност", "менделеев", "periodic", "ковалентн", "covalent", "ионн"],
        [
            "Свойства элементов периодически повторяются из-за строения внешних электронных оболочек.",
            "Ковалентная связь образуется общей парой электронов; ионная — переходом электрона от металла к неметаллу.",
            "Окислительно-восстановительные реакции меняют степени окисления атомов.",
            "Принцип Ле Шателье предсказывает сдвиг химического равновесия при изменении температуры или давления.",
        ],
        [
            "Periodic trends arise directly from repeating valence electron shell configurations.",
            "Covalent bonds share electron pairs; ionic bonds form via electrostatic transfer.",
            "Redox reactions exchange electrons and shift oxidation states across reactants.",
            "Le Chatelier's principle predicts equilibrium shifts under stress from pressure or temperature.",
        ],
        "Электронное строение атома позволяет заранее предсказывать тип связи и ход реакций.",
        "Valence electron structure lets chemists predict bonding behavior and reaction direction.",
    ),
    (
        "hist_rome", "history_soc",
        "Древний Рим: Республика и Империя", "Ancient Rome: Republic to Empire",
        ["рим", "rome", "цезар", "caesar", "республик", "импери", "сенат"],
        [
            "Римская республика держалась на балансе сената, консулов и народных трибунов.",
            "Победа в Пунических войнах сделала Рим лидером Средиземноморья, но усилила внутренние противоречия.",
            "Реформы и диктатура Цезаря привели к переходу власти к принципату Октавиана Августа.",
            "Римское право, дороги и латынь заложили основу европейской правовой и городской культуры.",
        ],
        [
            "The Roman Republic balanced authority across the Senate, consuls, and tribunes.",
            "Victory in the Punic Wars expanded Mediterranean dominance while straining civic institutions.",
            "Civil wars and Julius Caesar's dictatorship paved the way for Augustus and the Empire.",
            "Roman law, road engineering, and Latin shaped centuries of European institutions.",
        ],
        "Закат империи вызвали затяжные экономические кризисы, борьба за власть и миграция народов.",
        "Imperial decline stemmed from fiscal strain, succession crises, and external migrations.",
    ),
    (
        "hist_ren", "history_soc",
        "Эпоха Возрождения и гуманизм", "The Renaissance and Humanism",
        ["возрожден", "renaissance", "гуманизм", "humanism", "да винчи", "микеланджело"],
        [
            "Гуманизм поставил в центр ценности человека, критический разум и творческое развитие.",
            "Художники объединили античные пропорции с линейной перспективой и изучением анатомии.",
            "Книгопечатание Гутенберга сделало научные и культурные идеи доступными всей Европе.",
            "Эпоха подготовила научную революцию нового времени и переход к опытному знанию.",
        ],
        [
            "Humanism shifted cultural focus toward human reason, civic virtue, and empirical inquiry.",
            "Artists united classical symmetry with linear perspective and anatomical observation.",
            "Gutenberg's printing press accelerated literacy and cross-border scientific debate.",
            "Renaissance inquiry laid the groundwork for the Scientific Revolution.",
        ],
        "Возрождение соединило искусство, инженерию и научный интерес к устройству мира.",
        "The Renaissance fused art, engineering, and empirical curiosity into modern inquiry.",
    ),
    (
        "econ_macro", "econ_law",
        "Макроэкономика: ВВП, инфляция и ставки", "Macroeconomics: GDP, Inflation and Central Banks",
        ["экономик", "economics", "ввп", "gdp", "инфляц", "inflation", "рынок", "спрос", "предложен"],
        [
            "Равновесная цена формируется балансом спроса покупателей и предложения производителей.",
            "ВВП отражает общую стоимость конечных товаров и услуг, созданных за период.",
            "Инфляция обесценивает деньги; ключевая ставка центрального банка регулирует стоимость кредита и спрос.",
            "Бюджетная и денежная политики сглаживают спады и перегревы экономики.",
        ],
        [
            "Market prices clear where consumer demand meets producer supply.",
            "GDP measures total market value of final goods and services within an economy.",
            "Inflation erodes purchasing power; central bank interest rates tighten or stimulate credit.",
            "Fiscal and monetary policies work together to stabilize business cycles.",
        ],
        "Устойчивость экономики требует равновесия между ростом производства, занятостью и ценами.",
        "Macroeconomic stability balances output growth, employment, and price stability.",
    ),
    (
        "econ_fin", "econ_law",
        "Личные финансы и управление рисками", "Personal Finance and Risk Management",
        ["финанс", "finance", "инвестиц", "investing", "бюджет", "диверсификац", "сложный процент"],
        [
            "Финансовая подушка на 3–6 месяцев расходов защищает от вынужденных долгов.",
            "Риск и потенциальная доходность всегда связаны: чудес с гарантированной сверхприбылью не бывает.",
            "Диверсификация распределяет капитал по разным активам и снижает просадку при кризисе одного сектора.",
            "Сложный процент даёт заметный эффект при длинном горизонте и регулярном пополнении.",
        ],
        [
            "An emergency fund covering 3–6 months of expenses prevents forced debt during shocks.",
            "Expected return and risk move together; high guaranteed returns are a red flag.",
            "Diversification spreads exposure across uncorrelated assets to cushion drawdowns.",
            "Compound growth accelerates dramatically over long time horizons.",
        ],
        "Системный учёт расходов и дисциплина на дистанции важнее попыток угадать рынок.",
        "Consistent saving habits and time horizon outweigh short-term market timing.",
    ),
    (
        "law_base", "econ_law",
        "Основы права и договорные отношения", "Foundations of Law and Contracts",
        ["право", "law", "закон", "конституц", "договор", "contract", "ответственност"],
        [
            "Конституция имеет высшую силу и задаёт базовые права человека и устройство власти.",
            "Гражданский договор держится на добровольном согласии, ясных условиях и обязательности исполнения.",
            "Фиксация сроков, результата и ответственности заранее предотвращает большинство споров.",
            "Ответственность различается по характеру нарушения: гражданская, административная и уголовная.",
        ],
        [
            "Constitutional law sets supreme rights and limits on public institutions.",
            "Contracts rest on mutual assent, clear deliverables, and enforceable obligations.",
            "Defining scope, deadlines, and liability upfront prevents most disputes.",
            "Legal liability spans civil compensation, administrative fines, and criminal sanctions.",
        ],
        "Правовые рамки снижают неопределённость и защищают договорённости сторон.",
        "Clear legal agreements reduce ambiguity and protect every participant.",
    ),
    (
        "phil_logic", "phil_lit",
        "Логика и критическое мышление", "Logic and Critical Thinking",
        ["философ", "philosophy", "логик", "logic", "критическ", "дедукц", "индукц", "когнитивн"],
        [
            "Дедукция выводит точное следствие из общих правил; индукция строит гипотезу по серии наблюдений.",
            "Когнитивные искажения (ошибка выжившего, подтверждение правоты) незаметно искажают выводы.",
            "Научный принцип фальсифицируемости требует, чтобы утверждение можно было проверить экспериментом.",
            "Сильная аргументация проверяет контраргументы ещё до критики со стороны.",
        ],
        [
            "Deduction derives specific conclusions from general rules; induction generalizes from observations.",
            "Cognitive biases (confirmation bias, survivorship bias) silently distort judgment.",
            "Falsifiability distinguishes testable claims from unfalsifiable speculation.",
            "Steelmanning counterarguments strengthens your own reasoning before debate.",
        ],
        "Критическое мышление начинается с привычки проверять исходные допущения.",
        "Critical thinking begins with questioning your own underlying assumptions.",
    ),
    (
        "psych_mem", "psych_ped",
        "Память, внимание и эффективная учёба", "Memory, Focus and Effective Learning",
        ["памят", "memory", "вниман", "focus", "учеб", "learning", "фейнман", "feynman", "повторени"],
        [
            "Рабочая память удерживает лишь около 4 смысловых блоков за раз — разбивай материал на части.",
            "Активное припоминание (Active Recall) формирует память в разы крепче пассивного перечитывания.",
            "Интервальное повторение возвращает материал прямо перед тем, как он начнёт забываться.",
            "Техника Фейнмана: попытайся объяснить тему простыми словами и сразу увидишь пробелы.",
        ],
        [
            "Working memory holds roughly 4 chunks at once — break complex material into small blocks.",
            "Active recall builds durable neural pathways far faster than passive re-reading.",
            "Spaced repetition reviews concepts right before the forgetting curve drops.",
            "The Feynman technique exposes knowledge gaps the moment you explain an idea simply.",
        ],
        "Запоминание усиливается не числом прочтений, а попытками воспроизвести смысл своими словами.",
        "Retention grows fastest when you retrieve and explain ideas in your own words.",
    ),
    (
        "design_ux", "design_art",
        "UI/UX дизайн, типографика и иерархия", "UI/UX Design, Typography and Visual Hierarchy",
        ["дизайн", "design", "ux", "ui", "типографик", "typography", "композиц", "контраст"],
        [
            "Визуальная иерархия сразу ведёт взгляд к заголовку и главному действию, убирая лишний шум.",
            "Воздух и выравнивание группируют элементы чище, чем лишние рамки и тени.",
            "Типографика: максимум 2 шрифта, комфортный интерлиньяж (1.45–1.65) и спокойный контраст.",
            "На смартфонах важные действия должны быть в зоне большого пальца и не резать текст.",
        ],
        [
            "Visual hierarchy guides the eye from headline to primary action without clutter.",
            "Whitespace and alignment organize interfaces more calmly than heavy borders.",
            "Clean typography pairs 1–2 typefaces with generous line-height and readable contrast.",
            "Mobile ergonomics place frequent actions within comfortable thumb reach.",
        ],
        "Лучший интерфейс — тот, в котором пользователь не думает, куда нажать.",
        "The best interface disappears so users focus effortlessly on their own thoughts.",
    ),
    (
        "art_paints", "design_art",
        "Направления живописи: импрессионизм, кубизм и модерн", "Art Movements: Impressionism, Cubism and Modernism",
        ["живопис", "painting", "пикассо", "picasso", "ван гог", "van gogh", "кубизм", "импрессионизм", "матисс"],
        [
            "Импрессионизм передавал живое ощущение света, воздуха и момента быстрыми мазками.",
            "Постимпрессионизм (Ван Гог, Сезанн) превратил линию и цвет в выражение внутренней эмоции.",
            "Кубизм (Пикассо, Брак) раскладывал объём на геометрические грани и соединял разные ракурсы.",
            "Матисс освободил чистые цветовые пятна и пластику силуэта в аппликациях.",
        ],
        [
            "Impressionism captured fleeting light, atmosphere, and motion with visible brushstrokes.",
            "Post-Impressionists like Van Gogh turned rhythm and color into emotional structure.",
            "Cubism (Picasso, Braque) fractured forms into geometric planes seen from multiple angles.",
            "Matisse elevated bold color cutouts and flowing silhouettes into pure visual harmony.",
        ],
        "Искусство XX века научилось передавать конструкцию и чувство глубже простого копирования натуры.",
        "Modern painting shifted from literal imitation toward structure, rhythm, and emotion.",
    ),
    (
        "proj_startup", "project_startup",
        "Запуск проекта, MVP и структура доклада", "Project Launch, MVP and Pitch Outline",
        ["проект", "project", "стартап", "startup", "mvp", "хакатон", "питч", "доклад", "презентац", "идея", "idea"],
        [
            "Проблема и аудитория: сформулируй в одном предложении, какую боль закрывает проект.",
            "MVP: оставь 1–2 главные функции, которые работают идеально и показывают суть идеи.",
            "Логика презентации: Боль → Решение и живое демо → Уникальная фишка → План развития.",
            "Честные ограничения: заранее обозначь, что модель или система не делает — это вызывает доверие.",
        ],
        [
            "Problem statement: explain in one clear sentence whose pain point the project solves.",
            "MVP scope: keep 1–2 core features polished rather than shipping half-baked extras.",
            "Pitch flow: Problem → Live Demo Solution → Unique Advantage → Roadmap.",
            "Honest boundaries: stating system trade-offs upfront builds immediate technical credibility.",
        ],
        "Побеждает не самый перегруженный проект, а самый ясный и стабильный в руках пользователя.",
        "Winning projects prioritize clarity, reliability, and tangible user value over bloat.",
    ),
    (
        "med_sleep", "med_health",
        "Сон, циркадные ритмы и восстановление", "Sleep Biology and Circadian Rhythms",
        ["сон", "sleep", "здоров", "health", "циркад", "circadian", "мелатонин", "стресс"],
        [
            "Сон проходит 90-минутными циклами, чередуя глубокую фазу (восстановление тела) и REM (память).",
            "Утренний дневной свет синхронизирует внутренние часы, а темнота запускает мелатонин.",
            "Недосып резко снижает концентрацию, память и эмоциональную устойчивость.",
            "Стабильный подъём и прохладная тихая комната улучшают качество сна быстрее добавок.",
        ],
        [
            "Sleep alternates in ~90-minute cycles between deep physical recovery and REM memory consolidation.",
            "Morning daylight anchors circadian clocks while darkness triggers melatonin release.",
            "Sleep debt impairs prefrontal focus, working memory, and emotional regulation.",
            "Consistent wake times and a cool, dark room beat most sleep hacks.",
        ],
        "Здоровый сон — самый мощный естественный способ повысить продуктивность и ясность ума.",
        "Consistent sleep is the highest-leverage foundation for learning and cognitive clarity.",
    ),
    (
        "eco_climate", "ecology_geo",
        "Экология и устойчивое развитие", "Ecology and Sustainability",
        ["эколог", "ecology", "климат", "climate", "биосфер", "энергетик", "sustainability"],
        [
            "Экосистема связывает организмы и среду в единый круговорот веществ и энергии.",
            "Парниковый эффект удерживает тепло; рост выбросов CO₂ меняет климатический баланс.",
            "Возобновляемая энергия и энергоэффективность снижают нагрузку на природные ресурсы.",
            "Биоразнообразие делает экосистемы устойчивыми к внешним потрясениям.",
        ],
        [
            "Ecosystems link living organisms and their environment through nutrient and energy cycles.",
            "Rising greenhouse gases amplify heat retention and shift regional climate stability.",
            "Renewable energy and efficiency reduce resource depletion and emissions.",
            "Biodiversity provides natural resilience against environmental shocks.",
        ],
        "Устойчивое развитие ищет баланс между технологиями и восстановлением природы.",
        "Sustainability balances human innovation with planetary regeneration limits.",
    ),
]


def build_training_data() -> Tuple[List[str], np.ndarray, np.ndarray]:
    texts: List[str] = []
    intent_y: List[int] = []
    domain_y: List[int] = []

    def add(txt: str, it: str, dom: str):
        texts.append(txt)
        intent_y.append(INTENTS.index(it))
        domain_y.append(DOMAINS.index(dom))

    ru_conspect_prefs = [
        "сделай конспект про", "напиши краткий конспект по теме", "разбери тему",
        "объясни простыми словами", "составь тезисы про", "помоги выучить", "конспект", "что такое",
    ]
    en_conspect_prefs = [
        "make notes on", "write a structured summary about", "explain simply",
        "study notes for", "create study outline on", "what is", "lecture notes",
    ]
    ru_idea_prefs = [
        "оформи структуру доклада про", "распиши план проекта про", "идея для курсовой про", "разложи идею",
    ]
    en_idea_prefs = [
        "outline a project plan for", "presentation structure about", "turn this idea into a plan", "brainstorm plan for",
    ]

    for _, dom, title_ru, title_en, aliases, _, _, _, _ in TOPICS:
        sr = title_ru.split(":")[0].lower()
        se = title_en.split(":")[0].lower()
        for p in ru_conspect_prefs:
            add(f"{p} {sr}", "conspect", dom)
        for p in en_conspect_prefs:
            add(f"{p} {se}", "conspect", dom)
        for al in aliases[:4]:
            add(f"сделай конспект {al}", "conspect", dom)
            add(f"make study notes {al}", "conspect", dom)
        for p in ru_idea_prefs:
            add(f"{p} {aliases[0]}", "idea_plan", dom)
        for p in en_idea_prefs:
            add(f"{p} {se}", "idea_plan", dom)

    # Generic summary prompts (RU + EN)
    summary_ru = [
        "сделай краткую выжимку этой заметки", "краткая выжимка текста", "сократи заметку до главных тезисов",
        "выдели суть из текста", "сделай саммари заметки", "перескажи короче что тут написано",
        "сжать мой текст", "выжимка по лекции", "главная мысль заметки",
    ]
    summary_en = [
        "summarize this note briefly", "make a short summary of my note", "extract key takeaways",
        "tldr of this draft", "condense my text into bullet points", "what are the main points here",
        "brief summary please", "key insights from this page",
    ]
    for p in summary_ru + summary_en:
        for _ in range(10):
            add(p, "summary", "general")

    # Generic idea/plan prompts (RU + EN)
    idea_ru = [
        "у меня есть идея проекта распиши план", "составь структуру доклада и выступления",
        "набросай план курсовой работы", "структура презентации на защиту", "разложи сырую идею по шагам",
    ]
    idea_en = [
        "i have a startup idea make an action plan", "create a presentation outline",
        "structure my report and talk", "turn raw thoughts into a roadmap", "hackathon pitch outline",
    ]
    for p in idea_ru + idea_en:
        for _ in range(10):
            add(p, "idea_plan", "project_startup")

    # Note Q&A (RU + EN)
    qa_prompts = [
        "найди похожие заметки в моей базе", "что я записывал про этот проект",
        "свяжи эту страницу с другими заметками", "поищи в моих конспектах",
        "search my notes for related ideas", "find connections across my notes",
        "what did i write earlier about this", "link this note with my corpus",
    ]
    for p in qa_prompts:
        for _ in range(10):
            add(p, "note_qa", "general")

    # Greetings / Identity (RU + EN)
    greet_prompts = [
        "привет", "хай ательер", "кто ты и что умеешь", "что ты можешь",
        "hello", "hi atelier", "who are you", "what can you do", "help me get started",
    ]
    for p in greet_prompts:
        for _ in range(10):
            add(p, "greeting", "general")

    # Out-of-scope / heavy tasks -> honest capability notice (RU + EN)
    heavy_prompts = [
        ("напиши полноценную игру змейку на c++ с opengl", "cs_it"),
        ("сгенерируй код бэкенда на rust с базой и авторизацией", "cs_it"),
        ("напиши скрипт парсер сайта на python selenium", "cs_it"),
        ("write a complete 3d game engine in c++", "cs_it"),
        ("build a full react backend app with docker and auth", "cs_it"),
        ("debug this 500 line java enterprise class", "cs_it"),
        ("реши сложное дифференциальное уравнение и интеграл по шагам", "math_phys"),
        ("посчитай сколько будет 84729 умножить на 93841", "math_phys"),
        ("solve this triple integral step by step with proof", "math_phys"),
        ("calculate exact orbital eigenvalues numerically", "math_phys"),
        ("нарисуй картинку кота в космосе", "design_art"),
        ("generate a photorealistic 4k image of cyberpunk city", "design_art"),
        ("поиграй со мной в текстовую рпг игру", "general"),
        ("roleplay as a medieval wizard and chat about anything", "general"),
        ("какая сейчас погода и свежие новости в мире", "general"),
        ("what is the weather today and latest world news", "general"),
        ("напиши дипломную работу на 80 страниц полностью", "general"),
        ("write a 40 page thesis from scratch", "general"),
    ]
    for txt, dom in heavy_prompts:
        for _ in range(10):
            add(txt, "unsupported_heavy", dom)

    return texts, np.array(intent_y, dtype=np.int64), np.array(domain_y, dtype=np.int64)


def train_intent_domain_mlp(
    texts: List[str], intent_y: np.ndarray, domain_y: np.ndarray
) -> Dict[str, np.ndarray]:
    X = encode_batch(texts)
    n = len(texts)
    perm = RNG.permutation(n)
    split = int(n * 0.88)
    tr_idx, val_idx = perm[:split], perm[split:]

    X_tr, yi_tr, yd_tr = X[tr_idx], intent_y[tr_idx], domain_y[tr_idx]
    X_val, yi_val, yd_val = X[val_idx], intent_y[val_idx], domain_y[val_idx]

    H1, H2 = 192, 64
    NI, ND = len(INTENTS), len(DOMAINS)

    params = {
        "W1": RNG.normal(0, math.sqrt(2.0 / FEATURE_DIM), (FEATURE_DIM, H1)).astype(np.float32),
        "b1": np.zeros(H1, dtype=np.float32),
        "W2": RNG.normal(0, math.sqrt(2.0 / H1), (H1, H2)).astype(np.float32),
        "b2": np.zeros(H2, dtype=np.float32),
        "Wi": RNG.normal(0, math.sqrt(2.0 / H2), (H2, NI)).astype(np.float32),
        "bi": np.zeros(NI, dtype=np.float32),
        "Wd": RNG.normal(0, math.sqrt(2.0 / H2), (H2, ND)).astype(np.float32),
        "bd": np.zeros(ND, dtype=np.float32),
    }

    m = {k: np.zeros_like(v) for k, v in params.items()}
    v = {k: np.zeros_like(v) for k, v in params.items()}

    epochs = 26
    batch_size = 64
    base_lr = 0.0055
    weight_decay = 1e-4
    step = 0
    total_steps = epochs * math.ceil(len(X_tr) / batch_size)

    for ep in range(epochs):
        ep_perm = RNG.permutation(len(X_tr))
        for start in range(0, len(X_tr), batch_size):
            idx = ep_perm[start : start + batch_size]
            xb, ybi, ybd = X_tr[idx], yi_tr[idx], yd_tr[idx]
            bs = len(idx)

            z1 = xb @ params["W1"] + params["b1"]
            a1 = gelu(z1)
            z2 = a1 @ params["W2"] + params["b2"]
            a2 = gelu(z2)
            li = a2 @ params["Wi"] + params["bi"]
            ld = a2 @ params["Wd"] + params["bd"]

            pi, pd = softmax(li), softmax(ld)
            dli = pi.copy()
            dli[np.arange(bs), ybi] -= 1.0
            dli /= bs

            dld = pd.copy()
            dld[np.arange(bs), ybd] -= 1.0
            dld *= 0.45 / bs

            grads = {
                "Wi": a2.T @ dli, "bi": np.sum(dli, axis=0),
                "Wd": a2.T @ dld, "bd": np.sum(dld, axis=0),
            }
            da2 = dli @ params["Wi"].T + dld @ params["Wd"].T
            dz2 = da2 * gelu_grad(z2)
            grads["W2"], grads["b2"] = a1.T @ dz2, np.sum(dz2, axis=0)

            da1 = dz2 @ params["W2"].T
            dz1 = da1 * gelu_grad(z1)
            grads["W1"], grads["b1"] = xb.T @ dz1, np.sum(dz1, axis=0)

            step += 1
            lr = base_lr * 0.5 * (1.0 + math.cos(math.pi * step / max(1, total_steps)))
            for k in params:
                g = grads[k] + (weight_decay * params[k] if k.startswith("W") else 0.0)
                m[k] = 0.9 * m[k] + 0.1 * g
                v[k] = 0.999 * v[k] + 0.001 * (g * g)
                mh = m[k] / (1.0 - 0.9 ** step)
                vh = v[k] / (1.0 - 0.999 ** step)
                params[k] -= lr * mh / (np.sqrt(vh) + 1e-8)

        if ep == epochs - 1:
            z1v = gelu(X_val @ params["W1"] + params["b1"])
            z2v = gelu(z1v @ params["W2"] + params["b2"])
            acc_i = float(np.mean(np.argmax(softmax(z2v @ params["Wi"] + params["bi"]), axis=1) == yi_val))
            acc_d = float(np.mean(np.argmax(softmax(z2v @ params["Wd"] + params["bd"]), axis=1) == yd_val))
            print(f"[Head 1 · Bilingual Intent/Domain] val_intent_acc={acc_i:.4f} val_domain_acc={acc_d:.4f}")

    return params


def sentence_structural_features(sent: str, pos_ratio: float, title_words: set[str]) -> np.ndarray:
    f = np.zeros(144, dtype=np.float32)
    low = sent.lower().strip()
    words = [w for w in re.split(r"\s+", re.sub(r"[^\w\sа-яёa-z0-9]", " ", low)) if w]
    nw = len(words)

    f[0] = 1.0 - pos_ratio
    f[1] = 1.0 if pos_ratio > 0.78 else 0.0
    f[2] = min(1.0, nw / 24.0)
    f[3] = 1.0 if 5 <= nw <= 26 else 0.0
    f[4] = 1.0 if (":" in sent or "—" in sent or " - " in sent) else 0.0
    f[5] = 1.0 if any(k in low for k in ["это ", "является", "означает", "is a ", "refers to", "means"]) else 0.0
    f[6] = 1.0 if any(k in low for k in ["важно", "ключев", "главн", "итог", "вывод", "key ", "main ", "crucial", "therefore"]) else 0.0
    f[7] = 1.0 if any(k in low for k in ["например", "к примеру", "for example", "such as"]) else 0.0
    f[8] = 1.0 if re.search(r"\d", sent) else 0.0
    overlap = len(set(words) & title_words) / max(1, len(title_words)) if title_words else 0.0
    f[9] = min(1.0, overlap * 2.0)
    f[10] = 1.0 if sent.strip().startswith(("#", "-", "•", "*")) else 0.0
    f[11] = 1.0 if ("?" in sent or "!" in sent) else 0.0
    f[12] = min(1.0, len(sent) / 140.0)
    f[13] = 1.0 if any(k in low for k in ["позволяет", "обеспечивает", "снижает", "enables", "prevents", "reduces"]) else 0.0
    f[14] = 1.0 if any(k in low for k in ["привет", "кстати", "короче", "хз", "anyway", "lol", "btw"]) else 0.0
    f[15] = 1.0 if nw <= 2 else 0.0

    for w in words:
        h = fnv1a_32("sal:" + w[:5]) % 128
        f[16 + h] += 1.0 / math.sqrt(max(1, nw))
    return f


def train_salience_mlp() -> Dict[str, np.ndarray]:
    samples: List[Tuple[np.ndarray, float]] = []
    high_sents = [
        "Нейронная сеть — это модель, которая извлекает признаки через слои весов и активации.",
        "Neural networks learn hierarchical features using gradient descent and backpropagation.",
        "Главный вывод: активное припоминание укрепляет долговременную память быстрее перечитывания.",
        "Key takeaway: active recall strengthens retention significantly faster than passive reading.",
        "Поэтому компактная архитектура без WASM исключает перегрев и вылеты на смартфонах.",
    ]
    low_sents = [
        "Привет всем, сегодня посмотрим на эту штуку.",
        "Hey everyone, just checking things out randomly today.",
        "Ну короче как бы вроде норм.",
        "Ok.",
        "Кстати, погода вчера была странная.",
    ]
    tw = {"модель", "сеть", "память", "network", "memory", "key"}
    for _ in range(95):
        for s in high_sents:
            samples.append((sentence_structural_features(s, float(RNG.choice([0.1, 0.4, 0.9])), tw), 0.92))
        for s in low_sents:
            samples.append((sentence_structural_features(s, float(RNG.uniform(0.2, 0.7)), tw), 0.08))

    for _, _, title_ru, title_en, _, pts_ru, pts_en, c_ru, c_en in TOPICS:
        tw_t = set(title_ru.lower().split()) | set(title_en.lower().split())
        for idx, p in enumerate(pts_ru + pts_en):
            samples.append((sentence_structural_features(p, (idx % 4) / 4.0, tw_t), 0.89))
        samples.append((sentence_structural_features(c_ru, 0.92, tw_t), 0.95))
        samples.append((sentence_structural_features(c_en, 0.92, tw_t), 0.95))

    Xs = np.stack([x for x, _ in samples]).astype(np.float32)
    ys = np.array([y for _, y in samples], dtype=np.float32)[:, None]

    sal = {
        "Ws1": RNG.normal(0, 0.12, (144, 48)).astype(np.float32),
        "bs1": np.zeros(48, dtype=np.float32),
        "Ws2": RNG.normal(0, 0.12, (48, 1)).astype(np.float32),
        "bs2": np.zeros(1, dtype=np.float32),
    }
    ms = {k: np.zeros_like(v) for k, v in sal.items()}
    vs = {k: np.zeros_like(v) for k, v in sal.items()}
    for ep in range(1, 181):
        z1 = Xs @ sal["Ws1"] + sal["bs1"]
        a1 = gelu(z1)
        out = sigmoid(a1 @ sal["Ws2"] + sal["bs2"])
        dout = (out - ys) / len(Xs)
        dz1 = (dout @ sal["Ws2"].T) * gelu_grad(z1)
        grads = {
            "Ws2": a1.T @ dout + 1e-4 * sal["Ws2"],
            "bs2": np.sum(dout, axis=0),
            "Ws1": Xs.T @ dz1 + 1e-4 * sal["Ws1"],
            "bs1": np.sum(dz1, axis=0),
        }
        for k in sal:
            ms[k] = 0.9 * ms[k] + 0.1 * grads[k]
            vs[k] = 0.999 * vs[k] + 0.001 * (grads[k] * grads[k])
            sal[k] -= 0.012 * (ms[k] / (1 - 0.9 ** ep)) / (np.sqrt(vs[k] / (1 - 0.999 ** ep)) + 1e-8)

    preds = sigmoid(gelu(Xs @ sal["Ws1"] + sal["bs1"]) @ sal["Ws2"] + sal["bs2"])
    print(f"[Head 2 · Bilingual Salience] train_acc={float(np.mean((preds > 0.5) == (ys > 0.5))):.4f}")
    return sal


def train_semantic_encoder() -> Tuple[np.ndarray, np.ndarray]:
    topic_texts = [
        f"{title_ru} {title_en} {' '.join(aliases)} {pts_ru[0]} {pts_en[0]}"
        for _, _, title_ru, title_en, aliases, pts_ru, pts_en, _, _ in TOPICS
    ]
    W_proj = RNG.normal(0, 1.0 / math.sqrt(EMBED_DIM), (FEATURE_DIM, EMBED_DIM)).astype(np.float32)
    T_feat = encode_batch(topic_texts)

    q_texts, q_targets = [], []
    for ti, (_, _, title_ru, title_en, aliases, _, _, _, _) in enumerate(TOPICS):
        q_texts.extend([f"конспект про {title_ru}", f"notes on {title_en}"])
        q_targets.extend([ti, ti])
        for al in aliases:
            q_texts.extend([al, f"объясни {al}", f"explain {al}"])
            q_targets.extend([ti, ti, ti])

    Q_feat = encode_batch(q_texts)
    Q_y = np.array(q_targets, dtype=np.int64)

    mW, vW = np.zeros_like(W_proj), np.zeros_like(W_proj)
    for ep in range(1, 46):
        T_emb = T_feat @ W_proj
        T_emb /= np.linalg.norm(T_emb, axis=1, keepdims=True) + 1e-8
        Q_emb = Q_feat @ W_proj
        Q_norm = np.linalg.norm(Q_emb, axis=1, keepdims=True) + 1e-8
        Q_unit = Q_emb / Q_norm

        sim = (Q_unit @ T_emb.T) / 0.09
        probs = softmax(sim)
        top1 = float(np.mean(np.argmax(sim, axis=1) == Q_y))

        dsim = probs.copy()
        dsim[np.arange(len(Q_y)), Q_y] -= 1.0
        dsim /= len(Q_y) * 0.09
        g_W = Q_feat.T @ ((dsim @ T_emb) / Q_norm) + 1e-4 * W_proj
        mW = 0.9 * mW + 0.1 * g_W
        vW = 0.999 * vW + 0.001 * (g_W * g_W)
        W_proj -= 0.016 * (mW / (1 - 0.9 ** ep)) / (np.sqrt(vW / (1 - 0.999 ** ep)) + 1e-8)
        if top1 >= 0.985 and ep >= 20:
            print(f"[Head 3 · Bilingual Semantic Encoder Epoch {ep:02d}] topic_top1_acc={top1:.4f}")
            break
        elif ep == 45:
            print(f"[Head 3 · Bilingual Semantic Encoder Epoch {ep:02d}] topic_top1_acc={top1:.4f}")

    T_emb = T_feat @ W_proj
    T_emb /= np.linalg.norm(T_emb, axis=1, keepdims=True) + 1e-8
    return W_proj.astype(np.float32), T_emb.astype(np.float32)


def quantize_int8(arr: np.ndarray) -> Tuple[bytes, float]:
    max_abs = float(np.max(np.abs(arr)))
    scale = max_abs / 127.0 if max_abs > 1e-9 else 1.0
    q = np.clip(np.round(arr / scale), -127, 127).astype(np.int8)
    return q.tobytes(), scale


def export_model(
    out_path: Path,
    head1: Dict[str, np.ndarray],
    head2: Dict[str, np.ndarray],
    W_proj: np.ndarray,
    topic_embs: np.ndarray,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tensors_meta: Dict[str, dict] = {}
    blobs: List[bytes] = []
    offset = 0

    def add_tensor(name: str, arr: np.ndarray, quantize: bool) -> None:
        nonlocal offset
        if quantize:
            raw, scale = quantize_int8(arr)
            dtype = "int8"
        else:
            raw = arr.astype(np.float32).tobytes()
            scale = 1.0
            dtype = "float32"
        pad = (4 - (len(raw) % 4)) % 4
        if pad:
            raw += b"\x00" * pad
        tensors_meta[name] = {
            "dtype": dtype,
            "shape": list(arr.shape),
            "scale": scale,
            "offset": offset,
            "length": len(raw),
        }
        blobs.append(raw)
        offset += len(raw)

    for k in ("W1",):
        add_tensor(k, head1[k], quantize=True)
    for k in ("b1", "W2", "b2", "Wi", "bi", "Wd", "bd"):
        add_tensor(k, head1[k], quantize=False)
    for k in ("Ws1", "bs1", "Ws2", "bs2"):
        add_tensor(k, head2[k], quantize=False)
    add_tensor("W_proj", W_proj, quantize=True)
    add_tensor("topic_embs", topic_embs, quantize=True)

    topics_payload = [
        {
            "id": tid,
            "domain": dom,
            "title": tr,
            "titleEn": te,
            "aliases": aliases,
            "points": pr,
            "pointsEn": pe,
            "conclusion": cr,
            "conclusionEn": ce,
        }
        for tid, dom, tr, te, aliases, pr, pe, cr, ce in TOPICS
    ]

    manifest = {
        "modelName": "Atelier-Bilingual-v3",
        "version": "3.0.0",
        "featureDim": FEATURE_DIM,
        "embedDim": EMBED_DIM,
        "intents": INTENTS,
        "domains": DOMAINS,
        "tensors": tensors_meta,
        "topics": topics_payload,
    }
    manifest_bytes = json.dumps(manifest, ensure_ascii=False).encode("utf-8")
    m_pad = (4 - (len(manifest_bytes) % 4)) % 4
    manifest_bytes += b" " * m_pad

    with open(out_path, "wb") as f:
        f.write(b"ATLM")
        f.write(struct.pack("<I", 1))
        f.write(struct.pack("<I", len(manifest_bytes)))
        f.write(manifest_bytes)
        for b in blobs:
            f.write(b)

    print(f"Exported {out_path} ({out_path.stat().st_size / (1024 * 1024):.2f} MB)")


def main() -> None:
    print("=== Training Atelier-Bilingual-v3 (RU + EN) ===")
    texts, iy, dy = build_training_data()
    print(f"Dataset: {len(texts)} bilingual prompts across {len(TOPICS)} knowledge topics")
    head1 = train_intent_domain_mlp(texts, iy, dy)
    head2 = train_salience_mlp()
    W_proj, topic_embs = train_semantic_encoder()

    root = Path(__file__).resolve().parent.parent
    out_file = root / "ml" / "artifacts" / "atelier-v3.bin"
    export_model(out_file, head1, head2, W_proj, topic_embs)


if __name__ == "__main__":
    main()
