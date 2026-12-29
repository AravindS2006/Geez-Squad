'use client';
import Image from 'next/image';
import { useState } from 'react';
import { FOODS } from '@/lib/food-model';
import styles from './coach-day.module.css';
export function FoodLibrary() {
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState('1');
  const foods = FOODS.filter((food) =>
    [food.name, ...food.aliases].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const count = Number(quantity);
  return (
    <section className={styles.hub}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">NUTRITION</span>
          <h1>Food library</h1>
          <p>
            Estimated values from the studio’s existing serving guide. Recipes and portions vary.
            Check packaging and allergens before planning meals.
          </p>
        </div>
        <Image src="/library/1F957.svg" width={72} height={72} alt="" unoptimized />
      </div>
      <div className={styles.tools}>
        <label>
          Search foods{' '}
          <input
            type="search"
            placeholder="Idli, dal, rice…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Servings{' '}
          <input
            type="number"
            min="0.1"
            max="20"
            step="0.1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
      </div>
      {count < 0.1 || count > 20 ? (
        <p role="alert">Enter between 0.1 and 20 servings.</p>
      ) : !foods.length ? (
        <p>No matching foods. Try another name.</p>
      ) : (
        <div className={styles.foods}>
          {foods.map((f) => (
            <article className={styles.card} key={f.id}>
              <h3>{f.name}</h3>
              <p>
                {f.unit === 'g'
                  ? 'Per serving of 100 g'
                  : 'Per ' + f.unit + ' (' + f.grams + (f.drink ? ' ml' : ' g') + ')'}
              </p>
              <strong>
                ≈ {Math.round(f.kcal * count)} kcal for {count}{' '}
                {count === 1 ? 'serving' : 'servings'}
              </strong>
              <p>
                Protein {(f.protein * count).toFixed(1)} g · Carbs {(f.carbs * count).toFixed(1)} g
                · Fat {(f.fat * count).toFixed(1)} g
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
