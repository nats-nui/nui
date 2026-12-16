## INDEX
List of all the object stores for a connection

In the frontend, open **OBJECT STORES** from a connection to browse or manage
object stores. Open an object store's detail to access its **OBJECTS**; these
stores are separate from key-value buckets.


### URL
```
GET /api/connection/:connection_id/obj
```

- `connection_id`  
uuid of the connection to get the object stores for

### BODY
`null`


### RESPONSE
```
object_store_state[]
```
stores come with config = null

[OBJECT-STORE-STATE](./def/store-state.md)
