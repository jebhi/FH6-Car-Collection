import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const carDatabaseFile = path.join(projectRoot, "data", "cars.json");

export function readCarDatabase() {
  const database = JSON.parse(fs.readFileSync(carDatabaseFile, "utf8"));
  if (!database || !Array.isArray(database.cars)) {
    throw new Error(`Invalid car database: ${carDatabaseFile}`);
  }
  return database;
}

export function writeCarDatabase(database) {
  validateCars(database.cars);
  database.version = Number(database.version) || 1;
  database.updatedAt = new Date().toISOString();
  fs.writeFileSync(carDatabaseFile, `${JSON.stringify(database, null, 2)}\n`, "utf8");
}

export function validateCars(cars) {
  const ids = new Set();
  const catalogIds = new Set();
  for (const car of cars) {
    if (!car?.id || !car?.catalogId || !car?.vehicle || !car?.fullName) {
      throw new Error(`Car record is missing required fields: ${JSON.stringify(car)}`);
    }
    if (ids.has(car.id)) throw new Error(`Duplicate collection ID: ${car.id}`);
    if (catalogIds.has(car.catalogId)) throw new Error(`Duplicate catalog ID: ${car.catalogId}`);
    ids.add(car.id);
    catalogIds.add(car.catalogId);
  }
}

export function getCarIndex(database) {
  return new Map(database.cars.map(car => [car.catalogId, car]));
}
