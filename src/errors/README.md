# errors
The domain error classes. Each carries an HTTP status and a code, and the Express error middleware maps them to responses once, at the API boundary. Routes and services throw them and never build error responses. Depends on: nothing.
