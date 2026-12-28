use async_graphql::{
    ComplexObject, EmptyMutation, EmptySubscription, Object, Schema, SimpleObject, ID,
};
use std::sync::LazyLock;

static INVENTORY: LazyLock<Vec<Product>> = LazyLock::new(|| {
    vec![
        Product {
            upc: "1".to_string(),
            in_stock: Some(true),
            price: None,
            weight: None,
        },
        Product {
            upc: "2".to_string(),
            in_stock: Some(false),
            price: None,
            weight: None,
        },
        Product {
            upc: "3".to_string(),
            in_stock: Some(false),
            price: None,
            weight: None,
        },
        Product {
            upc: "4".to_string(),
            in_stock: Some(false),
            price: None,
            weight: None,
        },
        Product {
            upc: "5".to_string(),
            in_stock: Some(true),
            price: None,
            weight: None,
        },
        Product {
            upc: "6".to_string(),
            in_stock: Some(true),
            price: None,
            weight: None,
        },
        Product {
            upc: "7".to_string(),
            in_stock: Some(true),
            price: None,
            weight: None,
        },
        Product {
            upc: "8".to_string(),
            in_stock: Some(false),
            price: None,
            weight: None,
        },
        Product {
            upc: "9".to_string(),
            in_stock: Some(true),
            price: None,
            weight: None,
        },
    ]
});

#[derive(SimpleObject, Clone)]
#[graphql(extends, complex)]
pub struct Product {
    #[graphql(external)]
    upc: String,
    #[graphql(external)]
    weight: Option<i64>,
    #[graphql(external)]
    price: Option<i64>,
    in_stock: Option<bool>,
}

#[ComplexObject]
impl Product {
    #[graphql(requires = "price weight")]
    pub async fn shipping_estimate(&self) -> Option<i64> {
        if let Some(price) = self.price {
            if price > 1000 {
                return Some(0);
            }

            if let Some(weight) = self.weight {
                return Some(weight / 2);
            }
        }

        None
    }
}

pub struct Query;

#[Object(extends = true)]
impl Query {
    #[graphql(entity)]
    async fn find_product_by_id(
        &self,
        // Without `key`, all arguments would become part of the entity's key.
        #[graphql(key)] upc: ID,
        // The gateway sends these two for `shippingEstimate`.
        price: Option<i64>,
        weight: Option<i64>,
    ) -> Product {
        let product = INVENTORY
            .iter()
            .find(|product| product.upc == upc.as_str())
            .unwrap();
        Product {
            price,
            weight,
            ..product.clone()
        }
    }
}

pub fn get_subgraph() -> Schema<Query, EmptyMutation, EmptySubscription> {
    Schema::build(Query, EmptyMutation, EmptySubscription)
        .enable_federation()
        .finish()
}

#[cfg(test)]
mod tests {
    use super::*;
    use async_graphql::{value, Request, Variables};

    #[tokio::test]
    async fn estimates_shipping_from_what_the_gateway_sends() {
        let query = "query($representations: [_Any!]!) {
            _entities(representations: $representations) {
                ... on Product { inStock shippingEstimate }
            }
        }";
        let variables = value!({ "representations": [
            { "__typename": "Product", "upc": "1", "price": 899, "weight": 100 },
            { "__typename": "Product", "upc": "2", "price": 1299, "weight": 1000 },
            { "__typename": "Product", "upc": "3" },
        ] });
        let request = Request::new(query).variables(Variables::from_value(variables));
        let response = get_subgraph().execute(request).await;
        assert_eq!(response.errors, []);
        assert_eq!(
            response.data,
            value!({ "_entities": [
                { "inStock": true, "shippingEstimate": 50 },
                { "inStock": false, "shippingEstimate": 0 },
                { "inStock": false, "shippingEstimate": null },
            ] })
        );
    }

    #[test]
    fn has_only_the_upc_as_key() {
        let sdl =
            get_subgraph().sdl_with_options(async_graphql::SDLExportOptions::new().federation());
        assert!(
            sdl.contains(r#"extend type Product @key(fields: "upc") {"#),
            "{sdl}"
        );
    }
}
