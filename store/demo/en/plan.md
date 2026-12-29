# Launch plan

We open the new shop on **12 May**. This page is the one place for what is decided and what is left.

> [!NOTE]
> Prices are final. See `pricing.md` for the details.

## How an order travels

```mermaid
graph LR
  A[Cart] --> B{In stock?}
  B -->|yes| C[Pack]
  B -->|no| D[Notify]
  C --> E[Ship]
```

## This week

- [x] Agree on the design
- [x] Load test with 10,000 visitors
- [ ] Translate the help pages

| Task          | Owner | Days |
| ------------- | ----- | ---: |
| Payment check | Mia   |    2 |
| Help pages    | Noah  |    3 |

## Total price

```ts
export function total(items: Item[]): number {
  // Tax is already part of the price.
  return items.reduce((sum, item) => sum + item.price * item.count, 0)
}
```

## Delivery time

The average over $n$ orders:

$$
\bar{t} = \frac{1}{n} \sum_{i=1}^{n} t_i
$$
