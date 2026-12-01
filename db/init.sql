-- 1. Довідник марок автомобілів
CREATE TABLE IF NOT EXISTS brands (
    brand_id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    country VARCHAR(80) NOT NULL,
    founded_year INT CHECK (founded_year >= 1880 AND founded_year <= EXTRACT(YEAR FROM CURRENT_DATE)),
    website VARCHAR(150),
    description TEXT
);

-- 2. Довідник типів кузова
CREATE TABLE IF NOT EXISTS body_types (
    body_type_id SERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,
    class_code VARCHAR(20) NOT NULL,
    description TEXT
);

-- 3. Каталог моделей автомобілів
CREATE TABLE IF NOT EXISTS models (
    model_id SERIAL PRIMARY KEY,
    brand_id INT NOT NULL REFERENCES brands(brand_id) ON DELETE RESTRICT,
    body_type_id INT NOT NULL REFERENCES body_types(body_type_id) ON DELETE RESTRICT,
    name VARCHAR(100) NOT NULL,
    generation VARCHAR(50),
    fuel_type VARCHAR(30) NOT NULL CHECK (fuel_type IN ('Бензин', 'Дизель', 'Гібрид', 'Електро')),
    transmission VARCHAR(30) NOT NULL CHECK (transmission IN ('Автомат', 'Механіка', 'Варіатор', 'Робот')),
    engine_power_hp INT NOT NULL CHECK (engine_power_hp > 0),
    UNIQUE (brand_id, name, generation)
);

-- 4. Облік фізичних автомобілів у салоні
CREATE TABLE IF NOT EXISTS vehicles (
    vehicle_id SERIAL PRIMARY KEY,
    model_id INT NOT NULL REFERENCES models(model_id) ON DELETE RESTRICT,
    vin VARCHAR(17) NOT NULL UNIQUE,
    manufacture_year INT NOT NULL CHECK (manufacture_year >= 2000 AND manufacture_year <= EXTRACT(YEAR FROM CURRENT_DATE) + 1),
    color VARCHAR(50) NOT NULL,
    mileage_km INT NOT NULL DEFAULT 0 CHECK (mileage_km >= 0),
    price NUMERIC(12, 2) NOT NULL CHECK (price > 0),
    status VARCHAR(30) NOT NULL DEFAULT 'В наявності' CHECK (status IN ('В наявності', 'Заброньовано', 'Продано')),
    arrival_date DATE NOT NULL DEFAULT CURRENT_DATE
);

-- 5. База клієнтів автосалону
CREATE TABLE IF NOT EXISTS clients (
    client_id SERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    tax_id VARCHAR(20) NOT NULL UNIQUE,
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(100) UNIQUE,
    address VARCHAR(200) NOT NULL,
    registration_date DATE NOT NULL DEFAULT CURRENT_DATE
);

-- 6. Персонал автосалону
CREATE TABLE IF NOT EXISTS employees (
    employee_id SERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    position VARCHAR(100) NOT NULL,
    login VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'manager' CHECK (role IN ('admin', 'manager')),
    phone VARCHAR(30),
    hire_date DATE NOT NULL DEFAULT CURRENT_DATE,
    commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 2.50 CHECK (commission_rate >= 0 AND commission_rate <= 20)
);

-- 7. Договори купівлі-продажу
CREATE TABLE IF NOT EXISTS sales (
    sale_id SERIAL PRIMARY KEY,
    contract_number VARCHAR(40) NOT NULL UNIQUE,
    vehicle_id INT NOT NULL UNIQUE REFERENCES vehicles(vehicle_id) ON DELETE RESTRICT,
    client_id INT NOT NULL REFERENCES clients(client_id) ON DELETE RESTRICT,
    employee_id INT NOT NULL REFERENCES employees(employee_id) ON DELETE RESTRICT,
    sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
    final_price NUMERIC(12, 2) NOT NULL CHECK (final_price > 0),
    payment_method VARCHAR(30) NOT NULL CHECK (payment_method IN ('Готівка', 'Безготівковий', 'Кредит', 'Лізинг')),
    warranty_months INT NOT NULL DEFAULT 36 CHECK (warranty_months >= 0)
);

-- 8. Журнал записів на тест-драйв
CREATE TABLE IF NOT EXISTS test_drives (
    test_drive_id SERIAL PRIMARY KEY,
    vehicle_id INT NOT NULL REFERENCES vehicles(vehicle_id) ON DELETE RESTRICT,
    client_id INT NOT NULL REFERENCES clients(client_id) ON DELETE RESTRICT,
    employee_id INT NOT NULL REFERENCES employees(employee_id) ON DELETE RESTRICT,
    scheduled_at TIMESTAMP NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Заплановано' CHECK (status IN ('Заплановано', 'Проведено', 'Скасовано')),
    notes TEXT
);

-- Індекси для прискорення пошуку
CREATE INDEX IF NOT EXISTS idx_models_brand ON models(brand_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(status);
CREATE INDEX IF NOT EXISTS idx_vehicles_price ON vehicles(price);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_test_drives_status ON test_drives(status);

-- ==========================================
-- ПОЧАТКОВЕ НАПОВНЕННЯ ТЕСТОВИМИ ДАНИМИ
-- ==========================================

INSERT INTO brands (name, country, founded_year, website, description) VALUES
('Toyota', 'Японія', 1937, 'https://www.toyota.ua', 'Японський виробник легкових та комерційних автомобілів'),
('BMW', 'Німеччина', 1916, 'https://www.bmw.ua', 'Німецький концерн преміальних автомобілів'),
('Volkswagen', 'Німеччина', 1937, 'https://www.volkswagen.ua', 'Європейський виробник масових автомобілів'),
('Hyundai', 'Південна Корея', 1967, 'https://hyundai.com.ua', 'Корейський виробник автомобілів та електрокарів'),
('Skoda', 'Чехія', 1895, 'https://www.skoda-auto.ua', 'Чеський виробник практичних сімейних авто')
ON CONFLICT (name) DO NOTHING;

INSERT INTO body_types (name, class_code, description) VALUES
('Седан', 'D/E', 'Класичний триоб’ємний кузов із відокремленим багажником'),
('Кросовер', 'SUV-C', 'Універсальний міський автомобіль із підвищеним кліренсом'),
('Позашляховик', 'SUV-E', 'Повнопривідний автомобіль підвищеної прохідності'),
('Хетчбек', 'C', 'Компактний кузов із задніми дверима в багажний відсік'),
('Універсал', 'D-Wagon', 'Кузов зі збільшеним багажним відділенням')
ON CONFLICT (name) DO NOTHING;

INSERT INTO models (brand_id, body_type_id, name, generation, fuel_type, transmission, engine_power_hp) VALUES
(1, 2, 'RAV4', 'XA50 Hybrid', 'Гібрид', 'Варіатор', 218),
(1, 1, 'Camry', 'XV70', 'Бензин', 'Автомат', 207),
(2, 3, 'X5', 'G05', 'Дизель', 'Автомат', 298),
(3, 2, 'Tiguan', 'Mk3', 'Дизель', 'Робот', 193),
(4, 2, 'IONIQ 5', 'NE', 'Електро', 'Автомат', 325),
(5, 5, 'Octavia A8', 'Combi', 'Бензин', 'Автомат', 150)
ON CONFLICT DO NOTHING;

INSERT INTO vehicles (model_id, vin, manufacture_year, color, mileage_km, price, status, arrival_date) VALUES
(1, 'JTMRW3FV00D100001', 2025, 'Перлинно-білий', 15, 42500.00, 'В наявності', '2026-10-12'),
(1, 'JTMRW3FV00D100002', 2025, 'Темно-сірий', 10, 43200.00, 'Продано', '2026-09-20'),
(2, 'JTNB11HK803200003', 2025, 'Чорний металік', 12, 38900.00, 'В наявності', '2026-10-18'),
(3, 'WBAJU810609300004', 2026, 'Сапфіровий чорний', 8, 86500.00, 'Продано', '2026-10-01'),
(3, 'WBAJU810609300005', 2026, 'Мінерально-білий', 20, 88000.00, 'В наявності', '2026-11-02'),
(4, 'WVGZZZ5NZRW400006', 2025, 'Синій металік', 25, 45800.00, 'Заброньовано', '2026-10-25'),
(5, 'KM8KR4AE0RU500007', 2026, 'Сріблястий матовий', 5, 51200.00, 'В наявності', '2026-11-10'),
(6, 'TMBJJ7NX0PY600008', 2025, 'Графітовий сірий', 18, 31400.00, 'Продано', '2026-09-15')
ON CONFLICT (vin) DO NOTHING;

INSERT INTO clients (full_name, tax_id, phone, email, address) VALUES
('Коваленко Андрій Вікторович', '3214567890', '+380671112233', 'kovalenko.a@ukr.net', 'м. Київ, вул. Саксаганського, 45'),
('Шевченко Ірина Сергіївна', '3345678901', '+380502223344', 'shevchenko.i@gmail.com', 'м. Кременчук, вул. Соборна, 18'),
('Ткаченко Дмитро Олександрович', '3456789012', '+380933334455', 'tkachenko.d@gmail.com', 'м. Полтава, вул. Європейська, 12'),
('Мороз Оксана Петрівна', '3567890123', '+380974445566', 'moroz.o@ukr.net', 'м. Дніпро, пр. Науки, 74')
ON CONFLICT (tax_id) DO NOTHING;

INSERT INTO employees (full_name, position, login, password_hash, role, phone, commission_rate) VALUES
('Гончаренко Олег Іванович', 'Керівник відділу продажів', 'admin', 'hashed_admin_pass', 'admin', '+380675550001', 3.50),
('Савченко Наталія Миколаївна', 'Старший менеджер з продажів', 'savchenko', 'hashed_mgr_1', 'manager', '+380675550002', 2.50),
('Лисенко Артем Юрійович', 'Менеджер з продажів', 'lysenko', 'hashed_mgr_2', 'manager', '+380675550003', 2.00)
ON CONFLICT (login) DO NOTHING;

INSERT INTO sales (contract_number, vehicle_id, client_id, employee_id, sale_date, final_price, payment_method, warranty_months) VALUES
('AS-2026-0001', 2, 1, 2, '2026-10-05', 42800.00, 'Безготівковий', 36),
('AS-2026-0002', 4, 2, 1, '2026-10-22', 85000.00, 'Лізинг', 24),
('AS-2026-0003', 8, 3, 3, '2026-11-04', 31000.00, 'Кредит', 48)
ON CONFLICT (contract_number) DO NOTHING;

INSERT INTO test_drives (vehicle_id, client_id, employee_id, scheduled_at, status, notes) VALUES
(1, 4, 2, '2026-12-03 11:00:00', 'Заплановано', 'Клієнт цікавиться витратою пального в місті'),
(5, 1, 1, '2026-12-04 14:30:00', 'Заплановано', 'Порівняння комплектації M Sport'),
(6, 3, 3, '2026-11-28 10:00:00', 'Проведено', 'Клієнт забронював авто після поїздки')
ON CONFLICT DO NOTHING;