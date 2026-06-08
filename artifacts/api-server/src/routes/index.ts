import { Router, type IRouter } from "express";
import healthRouter from "./health";
import pingRouter from "./ping";
import mobileRouter from "./mobile";

const router: IRouter = Router();

router.use(healthRouter);
router.use(pingRouter);
router.use(mobileRouter);

export default router;
