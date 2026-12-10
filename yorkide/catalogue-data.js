// =========================================================
// YORKIDE — catalog-data.js (Source unique Catégories & Produits)
// =========================================================

const YORKIDE_CATEGORIES = [
  {
    id: "cat-tout",
    name: "Tout",
    badge: "",
    subCategories: []
  },
  {
    id: "cat-vedette",
    name: "En vedette",
    badge: "HOT",
    subCategories: [
      { id: "sub-v1", name: "Sandales", img: "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=200" },
      { id: "sub-v2", name: "Parfums", img: "https://images.unsplash.com/photo-1541643600914-78b084683601?w=200" },
      { id: "sub-v3", name: "Survêtements", img: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=200" }
    ]
  },
  {
    id: "cat-chaussures",
    name: "Chaussures",
    badge: "Gros",
    subCategories: [
      { id: "sub-c1", name: "Sandales", img: "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=200" },
      { id: "sub-c2", name: "Baskets", img: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200" }
    ]
  },
  {
    id: "cat-parfums",
    name: "Parfums",
    badge: "Offres",
    subCategories: [
      { id: "sub-p1", name: "Eau de Parfum", img: "https://images.unsplash.com/photo-1541643600914-78b084683601?w=200" },
      { id: "sub-p2", name: "Brumes & Coffrets", img: "https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=200" }
    ]
  },
  {
    id: "cat-mode",
    name: "Mode & Accessoires",
    badge: "",
    subCategories: [
      { id: "sub-m1", name: "Survêtements", img: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=200" },
      { id: "sub-m2", name: "Montres", img: "https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=200" }
    ]
  }
];

const YORKIDE_PRODUCTS = [
  {
    id: "prd-sandale-01",
    title: "Sandales Confortables Yorkide",
    desc: "Semelle souple et résistante. Dès 4 ou 5 paires, profitez d'un tarif de gros avantageux.",
    category: "Chaussures",
    subCategory: "Sandales",
    priceUsd: 10.00,
    oldPriceUsd: 14.00,
    img: "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=600",
    gallery: [
      "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?w=600",
      "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600"
    ],
    hasVariants: true,
    colors: [
      { name: "Bleu Marine", hex: "#0f172a" },
      { name: "Bleu Ciel", hex: "#38bdf8" },
      { name: "Noir", hex: "#1e293b" }
    ],
    sizes: ["38", "39", "40", "41", "42"],
    formats: ["1 Paire", "Lot Gros"],
    wholesaleThreshold: 4,
    wholesaleTiers: [
      { minQty: 4, label: "4+ pcs", name: "Gros 4+", unitUsd: 8.20, advantage: "Tarif gros actif dès 4 paires" },
      { minQty: 5, label: "5+ pcs", name: "Gros 5+", unitUsd: 7.50, advantage: "Avantage renforcé dès 5 paires" },
      { minQty: 10, label: "10+ pcs", name: "Gros 10+", unitUsd: 6.50, advantage: "Meilleur tarif gros dès 10 paires" }
    ]
  },
  {
    id: "prd-parfum-02",
    title: "Parfum Signature Yorkide 100ml",
    desc: "Fragrance longue tenue. Réduction spéciale appliquée automatiquement dès 3 parfums achetés.",
    category: "Parfums",
    subCategory: "Eau de Parfum",
    priceUsd: 15.00,
    oldPriceUsd: 22.00,
    img: "https://images.unsplash.com/photo-1541643600914-78b084683601?w=600",
    gallery: [
      "https://images.unsplash.com/photo-1541643600914-78b084683601?w=600",
      "https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=600"
    ],
    hasVariants: true,
    colors: [
      { name: "Flacon Navy", hex: "#0f172a" },
      { name: "Flacon Bleu Azur", hex: "#3b82f6" }
    ],
    sizes: ["50ml", "100ml"],
    formats: ["Flacon", "Coffret"],
    wholesaleThreshold: 3,
    wholesaleTiers: [
      { minQty: 3, label: "3+ pcs", name: "Pack 3 Parfums", unitUsd: 12.80, advantage: "Réduction spéciale dès 3 parfums" },
      { minQty: 6, label: "6+ pcs", name: "Gros 6+ Parfums", unitUsd: 11.20, advantage: "Tarif gros dès 6 parfums" },
      { minQty: 12, label: "12+ pcs", name: "Gros 12+ Parfums", unitUsd: 9.80, advantage: "Tarif distributeur dès 12 parfums" }
    ]
  },
  {
    id: "prd-montre-03",
    title: "Montre Minimaliste Bleu Navy",
    desc: "Boîtier élégant en acier avec bracelet confortable pour un usage quotidien.",
    category: "Mode & Accessoires",
    subCategory: "Montres",
    priceUsd: 14.00,
    oldPriceUsd: 20.00,
    img: "https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=600",
    gallery: [
      "https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=600"
    ],
    hasVariants: false,
    colors: [{ name: "Bleu Marine", hex: "#0f172a" }],
    sizes: ["Standard"],
    formats: ["Unité"],
    wholesaleThreshold: 5,
    wholesaleTiers: [
      { minQty: 5, label: "5+ pcs", name: "Gros 5+", unitUsd: 11.00, advantage: "Tarif gros dès 5 montres" },
      { minQty: 10, label: "10+ pcs", name: "Gros 10+", unitUsd: 9.50, advantage: "Tarif gros dès 10 montres" }
    ]
  },
  {
    id: "prd-vetement-04",
    title: "Survêtement Technique Yorkide",
    desc: "Coupe moderne pour entraînement et détente, disponible en plusieurs tailles et couleurs.",
    category: "Mode & Accessoires",
    subCategory: "Survêtements",
    priceUsd: 18.00,
    oldPriceUsd: 25.00,
    img: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600",
    gallery: [
      "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600"
    ],
    hasVariants: true,
    colors: [
      { name: "Bleu Marine", hex: "#0f172a" },
      { name: "Bleu Ciel", hex: "#38bdf8" }
    ],
    sizes: ["S", "M", "L", "XL"],
    formats: ["Ensemble", "Lot Gros"],
    wholesaleThreshold: 5,
    wholesaleTiers: [
      { minQty: 5, label: "5+ pcs", name: "Gros 5+", unitUsd: 14.00, advantage: "Tarif gros dès 5 ensembles" },
      { minQty: 15, label: "15+ pcs", name: "Gros 15+", unitUsd: 11.80, advantage: "Tarif gros dès 15 ensembles" }
    ]
  }
];