// Restaurante simulado para la demo. Los datos son inventados y así se dice en el portal.
import type { Ingrediente, Plato } from '../lib/types'

export const RESTAURANTE = {
  id: 'rest-001',
  nombre: 'Fonda La Quincena',
  ciudad: 'Bogotá',
}

export const INGREDIENTES: Ingrediente[] = [
  { id: 'pollo', nombre: 'Pollo', unidad: 'g', stock: 9000, vence_en_dias: 2, costo: 14000, compra_minima: 1000 },
  { id: 'res', nombre: 'Carne de res', unidad: 'g', stock: 6000, vence_en_dias: 3, costo: 32000, compra_minima: 1000 },
  { id: 'cerdo', nombre: 'Cerdo y chicharrón', unidad: 'g', stock: 4000, vence_en_dias: 3, costo: 26000, compra_minima: 1000 },
  { id: 'gallina', nombre: 'Gallina', unidad: 'g', stock: 3000, vence_en_dias: 2, costo: 18000, compra_minima: 1000 },
  { id: 'mojarra', nombre: 'Mojarra', unidad: 'und', stock: 6, vence_en_dias: 1, costo: 9000, compra_minima: 1 },
  { id: 'arroz', nombre: 'Arroz', unidad: 'g', stock: 25000, vence_en_dias: 180, costo: 4500, compra_minima: 5000 },
  { id: 'papa', nombre: 'Papa pastusa', unidad: 'g', stock: 15000, vence_en_dias: 10, costo: 2800, compra_minima: 5000 },
  { id: 'papa-criolla', nombre: 'Papa criolla', unidad: 'g', stock: 3000, vence_en_dias: 6, costo: 5000, compra_minima: 2000 },
  { id: 'platano', nombre: 'Plátano', unidad: 'und', stock: 25, vence_en_dias: 4, costo: 1200, compra_minima: 10 },
  { id: 'frijol', nombre: 'Fríjol', unidad: 'g', stock: 5000, vence_en_dias: 180, costo: 9000, compra_minima: 2000 },
  { id: 'huevo', nombre: 'Huevo', unidad: 'und', stock: 60, vence_en_dias: 15, costo: 600, compra_minima: 30 },
  { id: 'aguacate', nombre: 'Aguacate', unidad: 'und', stock: 10, vence_en_dias: 2, costo: 2500, compra_minima: 5 },
  { id: 'mazorca', nombre: 'Mazorca', unidad: 'und', stock: 12, vence_en_dias: 3, costo: 1500, compra_minima: 6 },
  { id: 'yuca', nombre: 'Yuca', unidad: 'g', stock: 6000, vence_en_dias: 5, costo: 3000, compra_minima: 2000 },
  { id: 'ahuyama', nombre: 'Ahuyama', unidad: 'g', stock: 9000, vence_en_dias: 2, costo: 2500, compra_minima: 2000 },
  { id: 'tomate', nombre: 'Tomate', unidad: 'g', stock: 4000, vence_en_dias: 4, costo: 4000, compra_minima: 2000 },
  { id: 'pan', nombre: 'Pan de hamburguesa', unidad: 'und', stock: 20, vence_en_dias: 3, costo: 1000, compra_minima: 10 },
  { id: 'queso', nombre: 'Queso campesino', unidad: 'g', stock: 3000, vence_en_dias: 8, costo: 24000, compra_minima: 1000 },
  { id: 'limon', nombre: 'Limón', unidad: 'und', stock: 80, vence_en_dias: 7, costo: 300, compra_minima: 50 },
  { id: 'leche-coco', nombre: 'Leche de coco', unidad: 'ml', stock: 3000, vence_en_dias: 5, costo: 12000, compra_minima: 1000 },
  { id: 'fruta', nombre: 'Fruta para jugo', unidad: 'g', stock: 10000, vence_en_dias: 3, costo: 4000, compra_minima: 2000 },
  { id: 'leche', nombre: 'Leche', unidad: 'ml', stock: 8000, vence_en_dias: 4, costo: 4200, compra_minima: 2000 },
  { id: 'chocolate', nombre: 'Chocolate de mesa', unidad: 'g', stock: 1000, vence_en_dias: 120, costo: 28000, compra_minima: 500 },
  { id: 'almojabana', nombre: 'Almojábana', unidad: 'und', stock: 14, vence_en_dias: 1, costo: 1500, compra_minima: 10 },
  { id: 'masa-maiz', nombre: 'Masa de maíz', unidad: 'g', stock: 4000, vence_en_dias: 3, costo: 6000, compra_minima: 2000 },
]

const e = (lluvia: number, festivo: number, quincena: number, fin_de_semana: number) => ({
  lluvia,
  festivo,
  quincena,
  fin_de_semana,
})

export const PLATOS: Plato[] = [
  {
    id: 'corriente', nombre: 'Almuerzo corriente', categoria: 'Plato fuerte', precio: 16000, base: 45,
    efectos: e(1.0, 0.6, 1.1, 0.7),
    receta: [
      { ingrediente_id: 'res', cantidad: 100 }, { ingrediente_id: 'arroz', cantidad: 150 },
      { ingrediente_id: 'frijol', cantidad: 100 }, { ingrediente_id: 'platano', cantidad: 0.5 },
      { ingrediente_id: 'tomate', cantidad: 50 }, { ingrediente_id: 'ahuyama', cantidad: 80 },
    ],
  },
  {
    id: 'pollo-asado', nombre: 'Pollo asado', categoria: 'Plato fuerte', precio: 24000, base: 26,
    efectos: e(1.05, 1.35, 1.2, 1.35),
    receta: [
      { ingrediente_id: 'pollo', cantidad: 400 }, { ingrediente_id: 'papa', cantidad: 200 },
      { ingrediente_id: 'arroz', cantidad: 100 },
    ],
  },
  {
    id: 'bandeja-paisa', nombre: 'Bandeja paisa', categoria: 'Plato fuerte', precio: 28000, base: 20,
    efectos: e(0.95, 1.3, 1.25, 1.3),
    receta: [
      { ingrediente_id: 'res', cantidad: 120 }, { ingrediente_id: 'cerdo', cantidad: 150 },
      { ingrediente_id: 'frijol', cantidad: 120 }, { ingrediente_id: 'arroz', cantidad: 150 },
      { ingrediente_id: 'huevo', cantidad: 1 }, { ingrediente_id: 'platano', cantidad: 0.5 },
      { ingrediente_id: 'aguacate', cantidad: 0.25 },
    ],
  },
  {
    id: 'arroz-pollo', nombre: 'Arroz con pollo', categoria: 'Plato fuerte', precio: 18000, base: 18,
    efectos: e(1.0, 1.1, 1.1, 1.0),
    receta: [
      { ingrediente_id: 'pollo', cantidad: 150 }, { ingrediente_id: 'arroz', cantidad: 180 },
      { ingrediente_id: 'tomate', cantidad: 40 },
    ],
  },
  {
    id: 'carne-asada', nombre: 'Carne asada', categoria: 'Plato fuerte', precio: 26000, base: 14,
    efectos: e(0.95, 1.3, 1.3, 1.3),
    receta: [
      { ingrediente_id: 'res', cantidad: 250 }, { ingrediente_id: 'papa', cantidad: 200 },
      { ingrediente_id: 'tomate', cantidad: 60 },
    ],
  },
  {
    id: 'sancocho', nombre: 'Sancocho de gallina', categoria: 'Sopa', precio: 22000, base: 12,
    efectos: e(1.6, 1.4, 1.05, 1.4),
    receta: [
      { ingrediente_id: 'gallina', cantidad: 250 }, { ingrediente_id: 'yuca', cantidad: 150 },
      { ingrediente_id: 'papa', cantidad: 120 }, { ingrediente_id: 'platano', cantidad: 0.5 },
      { ingrediente_id: 'mazorca', cantidad: 0.5 }, { ingrediente_id: 'arroz', cantidad: 100 },
    ],
  },
  {
    id: 'ajiaco', nombre: 'Ajiaco', categoria: 'Sopa', precio: 23000, base: 10,
    efectos: e(1.5, 1.1, 1.05, 1.15),
    receta: [
      { ingrediente_id: 'pollo', cantidad: 150 }, { ingrediente_id: 'papa', cantidad: 200 },
      { ingrediente_id: 'papa-criolla', cantidad: 120 }, { ingrediente_id: 'mazorca', cantidad: 0.5 },
      { ingrediente_id: 'aguacate', cantidad: 0.25 }, { ingrediente_id: 'arroz', cantidad: 80 },
    ],
  },
  {
    id: 'crema-ahuyama', nombre: 'Crema de ahuyama', categoria: 'Sopa', precio: 9000, base: 8,
    efectos: e(1.7, 1.0, 1.0, 0.9),
    receta: [{ ingrediente_id: 'ahuyama', cantidad: 250 }, { ingrediente_id: 'leche', cantidad: 100 }],
  },
  {
    id: 'mojarra', nombre: 'Mojarra frita', categoria: 'Plato fuerte', precio: 30000, base: 6,
    efectos: e(0.8, 1.7, 1.2, 1.5),
    receta: [
      { ingrediente_id: 'mojarra', cantidad: 1 }, { ingrediente_id: 'platano', cantidad: 1 },
      { ingrediente_id: 'arroz', cantidad: 120 }, { ingrediente_id: 'limon', cantidad: 1 },
    ],
  },
  {
    id: 'hamburguesa', nombre: 'Hamburguesa de la casa', categoria: 'Rápida', precio: 20000, base: 12,
    efectos: e(1.1, 1.2, 1.35, 1.5),
    receta: [
      { ingrediente_id: 'res', cantidad: 150 }, { ingrediente_id: 'pan', cantidad: 1 },
      { ingrediente_id: 'queso', cantidad: 30 }, { ingrediente_id: 'tomate', cantidad: 30 },
      { ingrediente_id: 'papa', cantidad: 150 },
    ],
  },
  {
    id: 'tamal', nombre: 'Tamal tolimense', categoria: 'Plato fuerte', precio: 12000, base: 8,
    efectos: e(1.3, 1.6, 1.0, 1.5),
    receta: [
      { ingrediente_id: 'masa-maiz', cantidad: 250 }, { ingrediente_id: 'cerdo', cantidad: 80 },
      { ingrediente_id: 'pollo', cantidad: 60 }, { ingrediente_id: 'huevo', cantidad: 0.5 },
    ],
  },
  {
    id: 'chocolate', nombre: 'Chocolate con almojábana', categoria: 'Bebida', precio: 8000, base: 7,
    efectos: e(1.9, 1.2, 1.0, 1.3),
    receta: [
      { ingrediente_id: 'chocolate', cantidad: 30 }, { ingrediente_id: 'leche', cantidad: 250 },
      { ingrediente_id: 'almojabana', cantidad: 1 }, { ingrediente_id: 'queso', cantidad: 30 },
    ],
  },
  {
    id: 'limonada-coco', nombre: 'Limonada de coco', categoria: 'Bebida', precio: 9000, base: 22,
    efectos: e(0.6, 1.4, 1.15, 1.3),
    receta: [{ ingrediente_id: 'limon', cantidad: 2 }, { ingrediente_id: 'leche-coco', cantidad: 120 }],
  },
  {
    id: 'jugo-natural', nombre: 'Jugo natural', categoria: 'Bebida', precio: 6000, base: 30,
    efectos: e(0.75, 1.2, 1.05, 1.1),
    receta: [{ ingrediente_id: 'fruta', cantidad: 200 }],
  },
  {
    id: 'arroz-leche', nombre: 'Arroz con leche', categoria: 'Postre', precio: 6000, base: 10,
    efectos: e(1.1, 1.2, 1.1, 1.2),
    receta: [{ ingrediente_id: 'arroz', cantidad: 40 }, { ingrediente_id: 'leche', cantidad: 150 }],
  },
]
