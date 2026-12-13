export class ApiResponse {
  constructor(statusCode, data = null, message = "Success") {
    this.statusCode = statusCode;
    this.success = statusCode < 400;
    this.message = message;
    this.data = data;
  }
}

export const sendSuccess = (res, statusCode = 200, message = "Success", data = null) =>
  res.status(statusCode).json(new ApiResponse(statusCode, data, message));
